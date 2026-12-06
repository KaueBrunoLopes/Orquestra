/** Tema da página do cliente gerado por IA a partir da logo (06/12/2026).
 *  Validação do tema, extração da resposta do modelo, download da logo e rotas do Admin sobre SQLite real.
 *  Nenhuma chamada à Cloudflare: a Workers AI e o download da logo são simulados no próprio teste. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';
import {coerceSuggestion,parseClientTheme,sanitizeClientTheme,themeInk,themePrompt,validThemeEmoji,THEME_ICONS,THEME_FONTS,type ClientTheme} from '../src/clientTheme.ts';
import {extractSuggestions,fetchLogo,generateThemeSuggestions,LOGO_MAX_BYTES,workersAiProvider,THEME_AI_MODEL} from '../src/clientThemeAi.ts';

const sample=(over:Partial<ClientTheme>={}):ClientTheme=>({v:1,name:'Brasa Urbana',description:'Chamas e preto fosco, como a logo.',primaryColor:'#C1272D',accentColor:'#F6A623',
 background:{style:'aurora',colors:['#1A1A1A','#C1272D','#F6A623']},font:'bebas',titleCase:'maiusculas',icons:['flame','beef'],emojis:['🔥','🍔'],
 motion:'chamas',density:'media',buttons:'solido',corners:'reto',actionEmojis:{menu:'🍔',waiter:'🙋',bill:'🧾'},...over});

test('tema válido passa; campos fora das listas fechadas são recusados',()=>{
 assert.deepEqual(sanitizeClientTheme(sample()),sample());
 assert.equal(sanitizeClientTheme({...sample(),v:2}),null);
 assert.equal(sanitizeClientTheme({...sample(),font:'Comic Sans'}),null);
 assert.equal(sanitizeClientTheme({...sample(),icons:['flame','script']}),null);
 assert.equal(sanitizeClientTheme({...sample(),icons:['flame','flame']}),null);
 assert.equal(sanitizeClientTheme({...sample(),motion:'explodir'}),null);
 assert.equal(sanitizeClientTheme({...sample(),primaryColor:'red'}),null);
 assert.equal(sanitizeClientTheme({...sample(),background:{style:'aurora',colors:['#000000','#FFFFFF']}}),null);
 assert.equal(sanitizeClientTheme({...sample(),name:'<img src=x onerror=alert(1)>'}),null);
 assert.equal(sanitizeClientTheme({...sample(),emojis:[]}),null);
 assert.equal(sanitizeClientTheme({...sample(),emojis:['🔥','a']}),null);
 assert.equal(sanitizeClientTheme({...sample(),actionEmojis:{menu:'"};background:url(x)'}}),null);
 assert.equal(sanitizeClientTheme({...sample(),actionEmojis:{checkout:'🔥'}}),null);
 assert.equal(parseClientTheme('nao-e-json'),null);
 assert.deepEqual(parseClientTheme(JSON.stringify(sample())),sample());
});
test('emojis: aceita pictogramas, tons de pele, ZWJ e bandeiras; recusa texto',()=>{
 for(const ok of ['🔥','🍔','👨‍🍳','👍🏽','🇧🇷','❤️'])assert.equal(validThemeEmoji(ok),true,ok);
 for(const bad of ['a','🔥🔥🔥🔥🔥🔥🔥🔥🔥','<','"','🔥 ',''])assert.equal(validThemeEmoji(bad),false,bad);
});
test('resposta solta da IA é aproveitada com padrões seguros; nada inventado passa',()=>{
 const theme=coerceSuggestion({name:'  Fogo  ',primaryColor:'#c1272d',accentColor:'nada',background:{style:'AURORA',colors:['#111111']},
  font:'BEBAS',icons:['flame','script','Flame','pizza'],emojis:['🔥','x','🍕'],motion:'chamas',actionEmojis:{menu:'🍕',bill:'conta'}},{primaryColor:'#8B0F14',accentColor:'#F4EDE4'});
 assert.ok(theme);
 assert.equal(theme!.name,'Fogo');assert.equal(theme!.primaryColor,'#C1272D');assert.equal(theme!.accentColor,'#F4EDE4');
 assert.deepEqual(theme!.background,{style:'aurora',colors:['#111111','#F4EDE4','#C1272D']});
 assert.equal(theme!.font,'bebas');assert.deepEqual(theme!.icons,['flame','pizza']);assert.deepEqual(theme!.emojis,['🔥','🍕']);
 assert.deepEqual(theme!.actionEmojis,{menu:'🍕'});assert.equal(theme!.buttons,'vidro');
 assert.equal(coerceSuggestion('texto',{primaryColor:'#8B0F14',accentColor:'#F4EDE4'}),null);
});
test('cor do texto escolhida pelo contraste com o fundo do tema',()=>{
 assert.equal(themeInk(sample()),'#FFFFFF');
 assert.equal(themeInk(sample({background:{style:'liso',colors:['#FFF4D6','#FFE7A3','#FFFFFF']}})),'#15181F');
});
test('instruções da IA listam só o que existe e pedem fonte parecida com a da logo',()=>{
 const prompt=themePrompt({restaurantName:'Brasa Burger',primaryColor:'#C1272D',accentColor:'#F6A623',hasLogo:true});
 for(const font of Object.keys(THEME_FONTS))assert.match(prompt.system,new RegExp('\\b'+font+' \\('));
 assert.match(prompt.system,new RegExp(THEME_ICONS.join(', ')));
 assert.match(prompt.system,/closest to the lettering of the logo/);
 assert.match(prompt.system,/flame, flame-kindling/);
 assert.match(prompt.user,/attached image is the restaurant logo/);
 assert.match(themePrompt({restaurantName:'X',primaryColor:'#000000',accentColor:'#FFFFFF',hasLogo:false}).user,/No logo image/);
});
test('extrai as sugestões de objeto pronto, texto JSON ou texto com JSON no meio',()=>{
 const list=[sample(),sample(),sample()];
 assert.equal(extractSuggestions({response:{suggestions:list}})?.length,3);
 assert.equal(extractSuggestions({response:'Aqui está: '+JSON.stringify({suggestions:list})+' Obrigado!'})?.length,3);
 assert.equal(extractSuggestions({response:'sem json'}),null);
 assert.equal(extractSuggestions(list)?.length,3);
});
const png=Uint8Array.from([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A,1,2,3,4]);
const respond=(body:BodyInit,init:ResponseInit&{url?:string}={})=>{const r=new Response(body,init);if(init.url)Object.defineProperty(r,'url',{value:init.url});return r;};
test('logo: PNG vira imagem para a IA; SVG, grande, HTTP e falha viram aviso',async()=>{
 const ok=await fetchLogo('https://logo.example/a.png',async()=>respond(png,{url:'https://logo.example/a.png'}));
 assert.ok(typeof ok!=='string');assert.equal((ok as any).mime,'image/png');assert.match((ok as any).dataUrl,/^data:image\/png;base64,iVBORw0KGgo/);
 assert.equal(await fetchLogo(null),'NO_LOGO');
 assert.equal(await fetchLogo('https://logo.example/a.svg',async()=>respond('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>')),'SVG');
 assert.equal(await fetchLogo('https://logo.example/a.bin',async()=>respond('GIF89a....')),'UNSUPPORTED_TYPE');
 assert.equal(await fetchLogo('https://logo.example/big.png',async()=>respond(png,{headers:{'content-length':String(LOGO_MAX_BYTES+1)}})),'TOO_LARGE');
 assert.equal(await fetchLogo('https://logo.example/a.png',async()=>respond(png,{url:'http://logo.example/a.png'})),'UNREACHABLE');
 assert.equal(await fetchLogo('https://logo.example/a.png',async()=>{throw new Error('dns');}),'UNREACHABLE');
 assert.equal(await fetchLogo('https://logo.example/a.png',async()=>respond('x',{status:404})),'UNREACHABLE');
});
test('Workers AI: envia a logo como imagem, pede JSON e tenta sem JSON mode se for recusado',async()=>{
 const calls:any[]=[];
 const ai={run:async(model:string,input:any)=>{calls.push({model,input});if(input.response_format)throw new Error('json mode unsupported');return {response:JSON.stringify({suggestions:[sample(),sample({name:'Outra'}),sample({name:'Terceira'})]})};}};
 const themes=await generateThemeSuggestions(workersAiProvider(ai),{restaurantName:'Brasa',primaryColor:'#C1272D',accentColor:'#F6A623',logo:{mime:'image/png',dataUrl:'data:image/png;base64,AAAA'}});
 assert.deepEqual(themes.map(t=>t.name),['Brasa Urbana','Outra','Terceira']);
 assert.equal(calls.length,2);assert.equal(calls[0].model,THEME_AI_MODEL);
 assert.equal(calls[0].input.response_format.type,'json_schema');assert.equal(calls[1].input.response_format,undefined);
 assert.deepEqual(calls[0].input.messages[1].content[1],{type:'image_url',image_url:{url:'data:image/png;base64,AAAA'}});
});
test('IA com resposta inútil: tenta 2 vezes e desiste com erro, sem inventar sugestões',async()=>{
 let n=0;
 await assert.rejects(generateThemeSuggestions({id:'fake',suggest:async()=>{n++;return {response:'desculpe'};}},{restaurantName:'X',primaryColor:'#000000',accentColor:'#FFFFFF',logo:null}),/AI_INVALID_RESPONSE/);
 assert.equal(n,2);
 await assert.rejects(generateThemeSuggestions({id:'fake',suggest:async()=>{throw new Error('down');}},{restaurantName:'X',primaryColor:'#000000',accentColor:'#FFFFFF',logo:null}),/AI_UNAVAILABLE/);
});

// --- Rotas reais do Worker sobre SQLite descartável ---
const root=new URL('../../../',import.meta.url),dir=new URL('database/migrations/',root);
const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync(new URL(f,dir),'utf8'));
type Bound={sql:string;args:any[]};
function prepare(sql:string,args:any[]=[]):any{return {sql,args,bind:(...v:any[])=>prepare(sql,v.map(x=>x===undefined?null:typeof x==='boolean'?Number(x):x)),
 first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),
 run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})};}
const DB={prepare,batch:async(list:Bound[])=>{
 db.exec('BEGIN');try{const result=list.map(q=>({meta:{changes:Number(db.prepare(q.sql).run(...q.args).changes)}}));db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}
}};
const out=await build({entryPoints:[decodeURIComponent(new URL('../src/index.ts',import.meta.url).pathname).replace(/^\/([A-Za-z]:)/,'$1')],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
const worker=(await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'))).default;
const origin='https://orquestra-homolog.test',at=new Date().toISOString(),later=new Date(Date.now()+86400_000).toISOString();
const sha=(v:string)=>createHash('sha256').update(v).digest('hex');
const baseEnv={DB,APP_ORIGIN:origin,ENVIRONMENT:'homologation',ROOMS:{idFromName:(s:string)=>s,get:()=>({fetch:async()=>new Response('ok')})}};
const ctx={waitUntil:(_p:Promise<unknown>)=>{}};
db.prepare("INSERT INTO admin_accounts(id,email_normalized,password_hash,totp_secret_enc,created_at) VALUES('adm_1','tooru@example.test','x','x',?)").run(at);
db.prepare("INSERT INTO admin_sessions(id,admin_id,token_digest,expires_at,mfa_verified) VALUES('ads_1','adm_1',?,?,1)").run(sha('admin-token'),later);
db.prepare("INSERT INTO admin_sessions(id,admin_id,token_digest,expires_at,mfa_verified) VALUES('ads_2','adm_1',?,?,0)").run(sha('admin-no-mfa'),later);
db.prepare("INSERT INTO restaurants(id,slug,name,logo_url,created_at) VALUES('rst_a','brasa','Brasa Burger','https://logo.example/brasa.png',?)").run(at);
db.prepare("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES('tbl_a','rst_a','01',?)").run(at);
const publicTag='tag-a-abcdefghijklmnopqrstuvwxyz012345';
db.prepare("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES('tag_a','rst_a','tbl_a',?,?)").run(publicTag,at);
async function call(env:any,path:string,{method='GET',body,csrf,token='admin-token'}:{method?:string;body?:unknown;csrf?:string;token?:string}={}){
 const headers:Record<string,string>={cookie:'tooru_admin='+token,'cf-connecting-ip':'198.51.100.9'};
 if(method!=='GET'){headers.origin=origin;headers['content-type']='application/json';if(csrf)headers['x-csrf-token']=csrf;}
 const res=await worker.fetch(new Request(origin+'/api/v1'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx);
 const text=await res.text();return {status:res.status,data:text?JSON.parse(text):null};
}
const P='/admin/restaurants/rst_a/client-theme';
test('Admin: sem IA ligada o botão fica indisponível e gerar responde 503',async()=>{
 const g=await call(baseEnv,P);
 assert.equal(g.status,200);assert.equal(g.data.theme,null);assert.equal(g.data.aiAvailable,false);assert.match(g.data.csrfToken,/^[a-f0-9]{64}$/);
 assert.equal((await call(baseEnv,P+'/suggestions',{method:'POST',body:{},csrf:g.data.csrfToken})).status,503);
 assert.equal((await call(baseEnv,P,{token:'admin-no-mfa'})).status,403);
 assert.equal((await call(baseEnv,P,{token:'outro'})).status,401);
});
test('Admin: gera 3 sugestões com a logo, aplica uma, cliente recebe o tema, remove',async()=>{
 const seen:any[]=[];
 const env={...baseEnv,AI:{run:async(_m:string,input:any)=>{seen.push(input);return {response:{suggestions:[sample(),sample({name:'Neon Grill',motion:'brilho'}),sample({name:'Rústico',font:'kaushan'})]}};}}};
 const originalFetch=globalThis.fetch;
 globalThis.fetch=(async(url:any)=>String(url)==='https://logo.example/brasa.png'?respond(png,{url:'https://logo.example/brasa.png'}):originalFetch(url)) as typeof fetch;
 try{
  const g=await call(env,P);assert.equal(g.data.aiAvailable,true);
  const csrf=g.data.csrfToken;
  assert.equal((await call(env,P+'/suggestions',{method:'POST',body:{}})).status,403);
  const s=await call(env,P+'/suggestions',{method:'POST',body:{},csrf});
  assert.equal(s.status,200,JSON.stringify(s.data));
  assert.equal(s.data.suggestions.length,3);assert.equal(s.data.basedOnLogo,true);assert.equal(s.data.notice,null);
  assert.match(seen[0].messages[1].content[1].image_url.url,/^data:image\/png;base64,/);
  // Nada é gravado só por gerar.
  assert.equal(Number((db.prepare('SELECT count(*) AS n FROM restaurant_client_theme').get() as any).n),0);
  assert.equal((await call(env,P+'/suggestions',{method:'POST',body:{logoUrl:'http://inseguro.example/x.png'},csrf})).status,422);
  assert.equal((await call(env,P,{method:'PUT',body:{theme:{...sample(),icons:['script']}},csrf})).status,422);
  const chosen=s.data.suggestions[1];
  const put=await call(env,P,{method:'PUT',body:{theme:chosen},csrf});
  assert.equal(put.status,200);assert.equal(put.data.theme.name,'Neon Grill');
  const row=db.prepare("SELECT primary_color,accent_color FROM restaurants WHERE id='rst_a'").get() as any;
  assert.deepEqual([row.primary_color,row.accent_color],['#C1272D','#F6A623']);
  const actions=(db.prepare("SELECT action FROM audit_logs WHERE restaurant_id='rst_a' ORDER BY occurred_at").all() as any[]).map(r=>r.action);
  assert.ok(actions.includes('CLIENT_THEME_SUGGESTED'));assert.ok(actions.includes('CLIENT_THEME_APPLIED'));
  const pub=await worker.fetch(new Request(origin+'/api/v1/public/tags/'+publicTag),env,ctx);
  const info=await pub.json() as any;
  assert.equal(pub.status,200);assert.equal(info.theme.name,'Neon Grill');assert.equal(info.theme.motion,'brilho');assert.equal(info.primaryColor,'#C1272D');
  assert.equal((await call(env,P)).data.theme.name,'Neon Grill');
  assert.equal((await call(env,P,{method:'DELETE',csrf})).status,200);
  assert.equal(((await (await worker.fetch(new Request(origin+'/api/v1/public/tags/'+publicTag),env,ctx)).json()) as any).theme,null);
  // Logo em SVG: gera pelo nome e avisa.
  globalThis.fetch=(async()=>respond('<svg xmlns="http://www.w3.org/2000/svg"/>')) as typeof fetch;
  const svg=await call(env,P+'/suggestions',{method:'POST',body:{},csrf});
  assert.equal(svg.status,200);assert.equal(svg.data.basedOnLogo,false);assert.match(svg.data.notice,/SVG/);
  assert.equal(seen.at(-1).messages[1].content.length,1);
 }finally{globalThis.fetch=originalFetch;}
});
test('Admin: limite por administrador protege a cota gratuita da IA',async()=>{
 const env={...baseEnv,AI:{run:async()=>({response:{suggestions:[sample(),sample(),sample()]}})}};
 db.exec("DELETE FROM security_rate_limits");
 db.exec("UPDATE restaurants SET logo_url=NULL WHERE id='rst_a'");
 const csrf=(await call(env,P)).data.csrfToken;
 const statuses:number[]=[];
 for(let i=0;i<13;i++)statuses.push((await call(env,P+'/suggestions',{method:'POST',body:{},csrf})).status);
 assert.deepEqual(statuses.slice(0,12),Array(12).fill(200));
 assert.equal(statuses[12],429);
});
test('página do cliente e Admin usam o tema só como aparência',()=>{
 const client=readFileSync(new URL('../../../apps/web/src/cliente/Cliente.tsx',import.meta.url),'utf8');
 const decor=readFileSync(new URL('../../../apps/web/src/cliente/ClientThemeDecor.tsx',import.meta.url),'utf8');
 const css=readFileSync(new URL('../../../apps/web/src/cliente/clientTheme.css',import.meta.url),'utf8');
 const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
 assert.match(client,/<ClientThemeDecor theme=\{restaurant\?\.theme\}\/>/);
 assert.match(client,/data-action="waiter"/);assert.match(client,/data-action="bill"/);assert.match(client,/data-action="menu"/);
 assert.match(decor,/className="client-theme-decor" aria-hidden="true"/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
 assert.match(css,/\.client-theme-decor\{position:fixed;inset:0;z-index:-1;overflow:hidden;pointer-events:none\}/);
 assert.match(admin,/<AdminThemeSuggestions key=\{selected\}/);
 // A CSP já libera o Google Fonts usado pelas fontes do tema.
 const headers=readFileSync(new URL('../../../apps/web/public/_headers',import.meta.url),'utf8');
 assert.match(headers,/style-src 'self' 'unsafe-inline' https:\/\/fonts\.googleapis\.com/);assert.match(headers,/font-src 'self' https:\/\/fonts\.gstatic\.com/);
});
