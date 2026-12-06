/**
 * Geração das 3 sugestões de tema por IA (decisão do proprietário, 06/12/2026: Workers AI da
 * Cloudflare agora, gratuito; Claude depois, se ele pedir).
 *
 * Para trocar de provedor basta outra implementação de ThemeAiProvider. Para o Claude, o caminho
 * previsto é: aprovar a dependência @anthropic-ai/sdk, o proprietário cadastrar ANTHROPIC_API_KEY
 * como secret do Worker (nunca no chat nem no repositório) e escolher o provedor por variável.
 */
import {coerceSuggestion,themePrompt,THEME_RESPONSE_SCHEMA,type ClientTheme} from './clientTheme.ts';

/** Binding da Workers AI (env.AI). Só o método usado aqui. */
export interface AiBinding {run(model:string,input:unknown):Promise<unknown>}

/** Modelo multimodal (imagem + texto) disponível no plano gratuito, sem aceite de licença por conta. */
export const THEME_AI_MODEL='@cf/meta/llama-4-scout-17b-16e-instruct';
export const LOGO_MAX_BYTES=2*1024*1024;

export type LogoImage={dataUrl:string;mime:'image/png'|'image/jpeg'|'image/webp'};
export type LogoProblem='NO_LOGO'|'UNREACHABLE'|'TOO_LARGE'|'SVG'|'UNSUPPORTED_TYPE';

export interface ThemeAiProvider {
 readonly id:string;
 suggest(input:{restaurantName:string;primaryColor:string;accentColor:string;logo:LogoImage|null}):Promise<unknown>;
}

export type ThemeAiErrorCode='AI_NOT_CONFIGURED'|'AI_UNAVAILABLE'|'AI_INVALID_RESPONSE';
export class ThemeAiError extends Error {
 readonly code:ThemeAiErrorCode;
 constructor(code:ThemeAiErrorCode){super(code);this.code=code;}
}

function imageType(bytes:Uint8Array):LogoImage['mime']|'svg'|null{
 if(bytes.length>8&&bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4E&&bytes[3]===0x47)return 'image/png';
 if(bytes.length>3&&bytes[0]===0xFF&&bytes[1]===0xD8&&bytes[2]===0xFF)return 'image/jpeg';
 if(bytes.length>12&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')return 'image/webp';
 const head=new TextDecoder().decode(bytes.slice(0,512)).toLowerCase();
 if(head.includes('<svg'))return 'svg';
 return null;
}
function base64(bytes:Uint8Array):string{
 let binary='';
 for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 return btoa(binary);
}

/** Baixa a logo (URL HTTPS já validada pelo cadastro) com limite de tamanho e tempo. */
export async function fetchLogo(url:string|null,fetcher:typeof fetch=fetch):Promise<LogoImage|LogoProblem>{
 if(!url)return 'NO_LOGO';
 let response:Response;
 try{
  response=await fetcher(url,{headers:{accept:'image/png,image/jpeg,image/webp,image/*;q=0.5'},redirect:'follow',signal:AbortSignal.timeout(8000)});
 }catch{return 'UNREACHABLE';}
 if(!response.ok||(response.url&&!response.url.startsWith('https://')))return 'UNREACHABLE';
 const declared=Number(response.headers.get('content-length')||0);
 if(declared>LOGO_MAX_BYTES)return 'TOO_LARGE';
 let bytes:Uint8Array;
 try{bytes=new Uint8Array(await response.arrayBuffer());}catch{return 'UNREACHABLE';}
 if(bytes.length>LOGO_MAX_BYTES)return 'TOO_LARGE';
 const type=imageType(bytes);
 if(type==='svg')return 'SVG';
 if(!type)return 'UNSUPPORTED_TYPE';
 return {mime:type,dataUrl:`data:${type};base64,${base64(bytes)}`};
}

/** Extrai o JSON da resposta do modelo (objeto pronto, texto JSON ou texto com JSON no meio). */
export function extractSuggestions(output:unknown):unknown[]|null{
 let value:unknown=output&&typeof output==='object'&&'response' in (output as object)?(output as {response:unknown}).response:output;
 if(typeof value==='string'){
  const start=value.indexOf('{'),end=value.lastIndexOf('}');
  if(start<0||end<=start)return null;
  try{value=JSON.parse(value.slice(start,end+1));}catch{return null;}
 }
 if(Array.isArray(value))return value;
 if(value&&typeof value==='object'&&Array.isArray((value as {suggestions?:unknown}).suggestions))return (value as {suggestions:unknown[]}).suggestions;
 return null;
}

export function workersAiProvider(ai:AiBinding,model=THEME_AI_MODEL):ThemeAiProvider{
 return {
  id:'workers-ai:'+model,
  async suggest(input){
   const prompt=themePrompt({restaurantName:input.restaurantName,primaryColor:input.primaryColor,accentColor:input.accentColor,hasLogo:!!input.logo});
   const content:unknown[]=[{type:'text',text:prompt.user}];
   if(input.logo)content.push({type:'image_url',image_url:{url:input.logo.dataUrl}});
   const base={messages:[{role:'system',content:prompt.system},{role:'user',content}],max_tokens:2600,temperature:0.85};
   try{
    return await ai.run(model,{...base,response_format:{type:'json_schema',json_schema:THEME_RESPONSE_SCHEMA}});
   }catch{
    // Se o JSON mode for recusado, tenta uma vez sem ele; o servidor valida o resultado de qualquer forma.
    return await ai.run(model,base);
   }
  }
 };
}

/** Pede as sugestões, valida e devolve exatamente 3. Tenta de novo uma vez se vierem incompletas. */
export async function generateThemeSuggestions(provider:ThemeAiProvider,input:{restaurantName:string;primaryColor:string;accentColor:string;logo:LogoImage|null}):Promise<ClientTheme[]>{
 for(let attempt=0;attempt<2;attempt++){
  let output:unknown;
  try{output=await provider.suggest(input);}catch{throw new ThemeAiError('AI_UNAVAILABLE');}
  const raw=extractSuggestions(output)??[];
  const fallback={primaryColor:input.primaryColor,accentColor:input.accentColor};
  const themes=raw.map(item=>coerceSuggestion(item,fallback)).filter((t):t is ClientTheme=>!!t);
  if(themes.length>=3)return themes.slice(0,3);
 }
 throw new ThemeAiError('AI_INVALID_RESPONSE');
}
