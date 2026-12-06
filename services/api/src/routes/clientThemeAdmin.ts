/** Admin TOORU: tema da página do cliente gerado por IA a partir da logo (06/12/2026).
 * GET   .../client-theme              tema atual, se a IA está disponível e o token CSRF
 * POST  .../client-theme/suggestions  gera 3 sugestões (nada é gravado)
 * PUT   .../client-theme              aplica uma sugestão (grava o tema e as cores principal/apoio)
 * DELETE .../client-theme             remove o tema (as cores ficam como estão)
 * Somente admin com MFA + CSRF; a sugestão escolhida é validada de novo no servidor.
 */
import type {Database,Env} from '../platform';
import {csrfAllowed,sessionCsrfToken} from '../auth/requestSecurity';
import {randomId} from '../crypto';
import {validBrandUrl} from '../branding';
import {parseClientTheme,sanitizeClientTheme} from '../clientTheme';
import {fetchLogo,generateThemeSuggestions,ThemeAiError,workersAiProvider,THEME_AI_MODEL,type ThemeAiProvider} from '../clientThemeAi';

type Helpers={one:(db:Database,sql:string,...args:unknown[])=>Promise<Record<string,any>|null>;readBody:(req:Request)=>Promise<any>;
 fail:(status:number,code:string)=>never;json:(data:unknown,status?:number)=>Response;now:()=>string;
 digest:(s:string)=>Promise<string>;cookies:(req:Request)=>Record<string,string>;
 throttle:(db:Database,scope:string,identifier:string,limit:number,windowMs:number)=>Promise<void>;
 /** Testes injetam provedor e download simulados; em produção ficam vazios. */
 provider?:ThemeAiProvider;fetcher?:typeof fetch};

/** Limites para caber com folga na cota gratuita diária da Workers AI (10 mil neurons/dia). */
export const THEME_SUGGESTION_LIMITS={perAdminHour:12,perPlatformDay:60} as const;

const LOGO_NOTICES:Record<string,string>={
 NO_LOGO:'Este restaurante ainda não tem logo cadastrada; as sugestões usaram o nome e as cores atuais.',
 SVG:'A logo está em SVG, formato que a IA não lê; as sugestões usaram o nome e as cores atuais. Para usar a logo, cadastre uma versão PNG, JPG ou WebP.',
 UNSUPPORTED_TYPE:'Não foi possível ler a imagem da logo (use PNG, JPG ou WebP); as sugestões usaram o nome e as cores atuais.',
 TOO_LARGE:'A logo tem mais de 2 MB; as sugestões usaram o nome e as cores atuais.',
 UNREACHABLE:'Não foi possível baixar a logo pelo link cadastrado; as sugestões usaram o nome e as cores atuais.'
};

export async function handleAdminClientTheme(req:Request,rid:string,sub:string,db:Database,env:Env,admin:{id:string;admin_id:string},h:Helpers){
 const token=h.cookies(req).tooru_admin;
 if(!await csrfAllowed(req,'admin-client-theme',token,h.digest))return h.fail(403,'CSRF_FAILED');
 const restaurant=await h.one(db,'SELECT id,name,logo_url,primary_color,accent_color FROM restaurants WHERE id=? AND deleted_at IS NULL',rid);
 if(!restaurant)return h.fail(404,'RESTAURANT_NOT_FOUND');
 const provider=h.provider??(env.AI?workersAiProvider(env.AI):null);
 if(sub===''&&req.method==='GET'){
  const row=await h.one(db,'SELECT theme_json,updated_at FROM restaurant_client_theme WHERE restaurant_id=?',rid);
  return h.json({theme:parseClientTheme(row?.theme_json),updatedAt:row?.updated_at??null,aiAvailable:!!provider,
   model:provider?THEME_AI_MODEL:null,csrfToken:await sessionCsrfToken('admin-client-theme',token,h.digest)});
 }
 if(sub==='/suggestions'&&req.method==='POST'){
  const body=await h.readBody(req);
  if(!body||typeof body!=='object'||Object.keys(body).some(k=>k!=='logoUrl'))return h.fail(422,'THEME_REQUEST_INVALID');
  // Permite gerar com a logo digitada e ainda não salva; senão usa a cadastrada.
  const logoUrl=body.logoUrl===undefined||body.logoUrl===''?restaurant.logo_url:body.logoUrl;
  if(logoUrl!==null&&!validBrandUrl(logoUrl))return h.fail(422,'THEME_REQUEST_INVALID');
  if(!provider)return h.fail(503,'AI_NOT_CONFIGURED');
  await h.throttle(db,'client-theme-admin',admin.admin_id,THEME_SUGGESTION_LIMITS.perAdminHour,3600_000);
  await h.throttle(db,'client-theme-platform','all',THEME_SUGGESTION_LIMITS.perPlatformDay,86400_000);
  const logo=await fetchLogo(logoUrl,h.fetcher);
  const image=typeof logo==='string'?null:logo;
  let suggestions;
  try{
   suggestions=await generateThemeSuggestions(provider,{restaurantName:restaurant.name,primaryColor:restaurant.primary_color,accentColor:restaurant.accent_color,logo:image});
  }catch(e){
   if(e instanceof ThemeAiError)return h.fail(e.code==='AI_NOT_CONFIGURED'?503:502,e.code);
   throw e;
  }
  const at=h.now();
  await db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata)
   VALUES(?,?,'ADMIN',?,'CLIENT_THEME_SUGGESTED','RESTAURANT',?,?,?)`)
   .bind(randomId('aud_'),rid,admin.admin_id,rid,at,JSON.stringify({provider:provider.id,basedOnLogo:!!image,logo:typeof logo==='string'?logo:'OK'})).run();
  return h.json({suggestions,basedOnLogo:!!image,notice:typeof logo==='string'?LOGO_NOTICES[logo]:null});
 }
 if(sub===''&&req.method==='PUT'){
  const body=await h.readBody(req);
  const theme=body&&typeof body==='object'&&Object.keys(body).every(k=>k==='theme')?sanitizeClientTheme(body.theme):null;
  if(!theme)return h.fail(422,'THEME_INVALID');
  const at=h.now(),marker=randomId('aud_');
  const guard=`EXISTS(SELECT 1 FROM admin_sessions s JOIN admin_accounts a ON a.id=s.admin_id WHERE s.id=? AND s.admin_id=? AND s.revoked_at IS NULL AND s.expires_at>? AND s.mfa_verified=1 AND a.status='ACTIVE')
   AND EXISTS(SELECT 1 FROM restaurants WHERE id=? AND deleted_at IS NULL)`;
  const proof='EXISTS(SELECT 1 FROM audit_logs WHERE id=? AND restaurant_id=?)';
  const results=await db.batch([
   db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata)
    SELECT ?,?,'ADMIN',?,'CLIENT_THEME_APPLIED','RESTAURANT',?,?,? WHERE ${guard}`)
    .bind(marker,rid,admin.admin_id,rid,at,JSON.stringify({name:theme.name,font:theme.font,motion:theme.motion,primaryColor:theme.primaryColor,accentColor:theme.accentColor}),admin.id,admin.admin_id,at,rid),
   db.prepare(`INSERT INTO restaurant_client_theme(restaurant_id,theme_json,source,updated_at,updated_by) SELECT ?,?,'AI',?,? WHERE ${proof}
    ON CONFLICT(restaurant_id) DO UPDATE SET theme_json=excluded.theme_json,updated_at=excluded.updated_at,updated_by=excluded.updated_by`)
    .bind(rid,JSON.stringify(theme),at,admin.admin_id,marker,rid),
   // O vidro e o botão Chamar Garçom já usam as cores principal/apoio: o tema grava nelas.
   db.prepare(`UPDATE restaurants SET primary_color=?,accent_color=? WHERE id=? AND ${proof}`).bind(theme.primaryColor,theme.accentColor,rid,marker,rid)
  ]);
  if(!Number(results[0]?.meta?.changes))return h.fail(401,'AUTH_EXPIRED');
  return h.json({theme,updatedAt:at});
 }
 if(sub===''&&req.method==='DELETE'){
  const at=h.now(),marker=randomId('aud_');
  await db.batch([
   db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at,metadata)
    SELECT ?,?,'ADMIN',?,'CLIENT_THEME_REMOVED','RESTAURANT',?,?,'{}' WHERE EXISTS(SELECT 1 FROM restaurant_client_theme WHERE restaurant_id=?)`)
    .bind(marker,rid,admin.admin_id,rid,at,rid),
   db.prepare('DELETE FROM restaurant_client_theme WHERE restaurant_id=?').bind(rid)
  ]);
  return h.json({theme:null});
 }
 return h.fail(405,'METHOD_NOT_ALLOWED');
}
