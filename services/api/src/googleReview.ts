/** Convite externo opcional após a conta concluída.
 * Nunca coletar nota, texto, Google ID ou dados do visitante.
 * A URL não é incluída nos metadados públicos da tag NFC.
 */
export type GoogleReviewSettings={enabled:boolean;url:string};
export const EMPTY_GOOGLE_REVIEW:GoogleReviewSettings={enabled:false,url:''};
export const REVIEW_INVITE_WINDOW_MS=30*60*1000;
const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);

/** Somente destinos Google em HTTPS. O link deve ser obtido no Perfil da Empresa. */
export function safeGoogleReviewUrl(value:string):boolean{
 if(!value||value.length>500||/\s|[\u0000-\u001f\u007f]/.test(value))return false;
 try{
  const url=new URL(value);
  if(url.protocol!=='https:'||url.username||url.password||url.hash||url.port&&url.port!=='443')return false;
  const host=url.hostname.toLowerCase();
  const path=url.pathname;
  if(host==='g.page')return /^\/r\/[A-Za-z0-9_-]+\/review\/?$/.test(path);
  if(host==='search.google.com')return path==='/local/writereview'&&!!url.searchParams.get('placeid');
  // Alguns links compartilhados pelo Perfil da Empresa usam Google Maps;
  // exige path de Maps, e proíbe parâmetros de redirecionamento.
  if(host==='www.google.com'||host==='google.com'||host==='maps.google.com'){
   if(!path.startsWith('/maps/')&&!path.startsWith('/maps?')&&path!=='/maps')return false;
   if(['continue','redirect','redirect_uri','url','next'].some(key=>url.searchParams.has(key)))return false;
   return true;
  }
  return false;
 }catch{return false;}
}
export function normalizeGoogleReviewSettings(raw:unknown):GoogleReviewSettings|null{
 if(!isRecord(raw)||typeof raw.enabled!=='boolean'||typeof raw.url!=='string')return null;
 if(raw.url!==raw.url.trim())return null;
 if(raw.url&&!safeGoogleReviewUrl(raw.url))return null;
 if(raw.enabled&&!raw.url)return null;
 return {enabled:raw.enabled,url:raw.url};
}
export function parseGoogleReviewSettings(enabled:unknown,url:unknown):GoogleReviewSettings{
 return normalizeGoogleReviewSettings({enabled:enabled===1||enabled===true,url:typeof url==='string'?url:''})??{...EMPTY_GOOGLE_REVIEW};
}
export function eligibleAfterBillClose(closedAt:unknown,reason:unknown,revokedAt:unknown,nowMs=Date.now()):boolean{
 if(reason!=='BILL_COMPLETED'||typeof closedAt!=='string'||typeof revokedAt!=='string')return false;
 const closedMs=Date.parse(closedAt),revokedMs=Date.parse(revokedAt);
 if(!Number.isFinite(closedMs)||!Number.isFinite(revokedMs)||!Number.isFinite(nowMs))return false;
 const age=nowMs-closedMs;
 return age>=0&&age<=REVIEW_INVITE_WINDOW_MS&&revokedMs>=closedMs-1000;
}
