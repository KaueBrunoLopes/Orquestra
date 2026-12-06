/** Conteúdo explicitamente público, administrado apenas pelo restaurante autenticado.
 * Não guardar credenciais internas ou dados pessoais do visitante.
 */
type ToggleText={enabled:boolean;text:string};
type SocialLink={enabled:boolean;url:string};
export type SocialNetwork='instagram'|'facebook'|'tiktok'|'whatsapp'|'website';
export const SOCIAL_NETWORKS=['instagram','facebook','tiktok','whatsapp','website'] as const;
export interface GuestContent{
 /** `password`: só da rede de visitantes, mostrada para o cliente copiar (pedido do proprietário, 06/12/2026). */
 wifi:{enabled:boolean;ssid:string;note:string;password?:string};
 hours:ToggleText;
 accessibility:ToggleText;
 notice:ToggleText;
 social:Record<SocialNetwork,SocialLink>;
 /** "Destaque da casa" no alto da lista de botões do NFC (pedido do proprietário, 06/12/2026). Opcional: conteúdo antigo continua válido. */
 highlight?:{enabled:boolean;title:string;subtitle:string;photoUrl?:string};
}
export interface PublicGuestInfo{
 wifi:{ssid:string;note:string;password?:string}|null;
 hours:string|null;
 accessibility:string|null;
 notice:string|null;
 social:Partial<Record<SocialNetwork,string>>;
 highlight?:{title:string;subtitle:string;photoUrl?:string};
}
export function emptyGuestContent():GuestContent{
 return {
  wifi:{enabled:false,ssid:'',note:''},
  hours:{enabled:false,text:''},
  accessibility:{enabled:false,text:''},
  notice:{enabled:false,text:''},
  social:{
   instagram:{enabled:false,url:''},
   facebook:{enabled:false,url:''},
   tiktok:{enabled:false,url:''},
   whatsapp:{enabled:false,url:''},
   website:{enabled:false,url:''}
  }
 };
}
const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const cleanText=(v:unknown,max:number):string|null=>{
 if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v))return null;
 return v.trim();
};
const HOSTS:Record<Exclude<SocialNetwork,'website'>,string[]>={
 instagram:['instagram.com','www.instagram.com'],
 facebook:['facebook.com','www.facebook.com','m.facebook.com','fb.com','www.fb.com'],
 tiktok:['tiktok.com','www.tiktok.com','m.tiktok.com'],
 whatsapp:['wa.me','api.whatsapp.com','www.whatsapp.com']
};
export function safeSocialUrl(value:string,network:SocialNetwork):boolean{
 if(!value)return true;
 if(value.length>500||/\s/.test(value))return false;
 try{
  const url=new URL(value);
  if(url.protocol!=='https:'||url.username||url.password||url.hash||url.port&&url.port!=='443')return false;
  const host=url.hostname.toLowerCase();
  if(host==='localhost'||host.endsWith('.localhost')||host==='127.0.0.1'||host==='0.0.0.0'||host==='[::1]'||!host.includes('.'))return false;
  if(network!=='website'&&!HOSTS[network].includes(host))return false;
  return true;
 }catch{return false;}
}
export function normalizeGuestContent(input:unknown):GuestContent|null{
 if(!isRecord(input)||!isRecord(input.wifi)||!isRecord(input.social))return null;
 const w=input.wifi;
 if(typeof w.enabled!=='boolean')return null;
 const ssid=cleanText(w.ssid,64),note=cleanText(w.note,220),password=w.password===undefined?'':cleanText(w.password,63);
 if(ssid===null||note===null||password===null||w.enabled&&!ssid&&!note)return null;
 const result=emptyGuestContent();result.wifi={enabled:w.enabled,ssid,note};if(password)result.wifi.password=password;
 for(const key of ['hours','accessibility','notice'] as const){
  const entry=input[key];if(!isRecord(entry)||typeof entry.enabled!=='boolean')return null;
  const max=key==='notice'?400:350;
  const text=cleanText(entry.text,max);
  if(text===null||entry.enabled&&!text)return null;
  result[key]={enabled:entry.enabled,text};
 }
 for(const network of SOCIAL_NETWORKS){
  const entry=input.social[network];if(!isRecord(entry)||typeof entry.enabled!=='boolean')return null;
  const url=cleanText(entry.url,500);
  if(url===null||!safeSocialUrl(url,network)||entry.enabled&&!url)return null;
  result.social[network]={enabled:entry.enabled,url};
 }
 if(input.highlight!==undefined){
  const h=input.highlight;if(!isRecord(h)||typeof h.enabled!=='boolean')return null;
  const title=cleanText(h.title,60),subtitle=cleanText(h.subtitle,120);
  /* Foto opcional por link HTTPS, igual à capa e às fotos do cardápio (pedido do proprietário, 06/12/2026). */
  const photoUrl=h.photoUrl===undefined?'':cleanText(h.photoUrl,500);
  if(title===null||subtitle===null||photoUrl===null||/[<>]/.test(title+subtitle)||h.enabled&&title.length<2||!safeSocialUrl(photoUrl,'website'))return null;
  result.highlight={enabled:h.enabled,title,subtitle};if(photoUrl)result.highlight.photoUrl=photoUrl;
 }
 return result;
}
export function parseGuestContent(raw:unknown):GuestContent{
 if(typeof raw!=='string'||raw.length>10000)return emptyGuestContent();
 try{return normalizeGuestContent(JSON.parse(raw))??emptyGuestContent();}
 catch{return emptyGuestContent();}
}
export function publicGuestInfo(config:GuestContent):PublicGuestInfo{
 const out:PublicGuestInfo={
  wifi:config.wifi.enabled&&(config.wifi.ssid||config.wifi.note)?{ssid:config.wifi.ssid,note:config.wifi.note,...(config.wifi.password?{password:config.wifi.password}:{})}:null,
  hours:config.hours.enabled&&config.hours.text?config.hours.text:null,
  accessibility:config.accessibility.enabled&&config.accessibility.text?config.accessibility.text:null,
  notice:config.notice.enabled&&config.notice.text?config.notice.text:null,
  social:{}
 };
 for(const network of SOCIAL_NETWORKS){
  const link=config.social[network];
  if(link.enabled&&link.url&&safeSocialUrl(link.url,network))out.social[network]=link.url;
 }
 if(config.highlight?.enabled&&config.highlight.title){
  out.highlight={title:config.highlight.title,subtitle:config.highlight.subtitle};
  if(config.highlight.photoUrl&&safeSocialUrl(config.highlight.photoUrl,'website'))out.highlight.photoUrl=config.highlight.photoUrl;
 }
 return out;
}
