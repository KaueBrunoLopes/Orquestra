/** Link comercial global da TOORU. Não pertence a um restaurante. */
export type TooruContactSettings={enabled:boolean;url:string};
export const EMPTY_TOORU_CONTACT:TooruContactSettings={enabled:false,url:''};

export function safeTooruContactUrl(value:string):boolean{
 if(!value||value.length>500||/[\s\u0000-\u001f\u007f]/.test(value))return false;
 try{
  const url=new URL(value);
  const host=url.hostname.toLowerCase();
  if(url.protocol!=='https:'||url.username||url.password||url.port&&url.port!=='443')return false;
  if(!host.includes('.')||host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local'))return false;
  if(/^(\d{1,3}\.){3}\d{1,3}$/.test(host)||host.includes(':')||host==='0.0.0.0')return false;
  return true;
 }catch{return false;}
}

export function normalizeTooruContactSettings(value:unknown):TooruContactSettings|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const input=value as Record<string,unknown>;
 if(typeof input.enabled!=='boolean'||typeof input.url!=='string')return null;
 const url=input.url.trim();
 if(url&&!safeTooruContactUrl(url)||input.enabled&&!url)return null;
 return {enabled:input.enabled,url};
}
export function parseTooruContactSettings(enabled:unknown,url:unknown):TooruContactSettings{
 const clean=typeof url==='string'?url:'';
 return Number(enabled)===1&&safeTooruContactUrl(clean)?{enabled:true,url:clean}:{enabled:false,url:safeTooruContactUrl(clean)?clean:''};
}
/** Somente a URL explicitamente ativada e validada é pública. */
export function publicTooruContactUrl(enabled:unknown,url:unknown):string|null{
 const settings=parseTooruContactSettings(enabled,url);
 return settings.enabled?settings.url:null;
}
