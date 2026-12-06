/** Campos seguros de personalização, definidos exclusivamente pelo admin TOORU. */
export const DEFAULT_BRAND = {
  primaryColor: '#8B0F14',
  accentColor: '#F4EDE4',
  welcomeMessage: 'Como podemos ajudar?',
  welcomeSubtitle: 'Acesse nosso cardápio, chame o garçom ou peça a conta com facilidade.'
} as const;
export function validBrandUrl(value: unknown): boolean {
  if(value===null)return true;
  if(typeof value!=='string'||value.length>2048)return false;
  try {
    const url=new URL(value);
    return url.protocol==='https:' && !url.username && !url.password && !!url.hostname && !url.hash;
  } catch { return false; }
}
export function normalizedColor(value: unknown): string|null {
  if(typeof value!=='string'||!/^#[0-9a-fA-F]{6}$/.test(value))return null;
  return value.toUpperCase();
}
function luminance(color:string):number {
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
  return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
}
export function contrastRatio(first:string,second:string):number {
  const a=luminance(first),b=luminance(second);
  return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}
/** Escolha livre (pedido do proprietário, 06/12/2026): qualquer cor HEX válida é aceita; o contraste
 *  vira só um aviso no Admin, que não impede salvar. */
export function validBrandColors(primary:string|null,accent:string|null):boolean {
  return !!primary && !!accent;
}
/** Aviso não bloqueante: texto branco sobre a cor principal fica difícil de ler abaixo de 3:1. */
export function lowContrastOnWhite(color:string):boolean {
  return contrastRatio(color,'#FFFFFF')<3;
}
export function validWelcomeMessage(value:unknown):boolean {
  return typeof value==='string'&&value.trim().length>=2&&value.trim().length<=120;
}
export function validTimezone(value:unknown):boolean {
  if(typeof value!=='string'||value.length>80)return false;
  try {new Intl.DateTimeFormat('en-US',{timeZone:value});return true;}catch{return false;}
}

/** O texto de apoio pode ser ocultado, mas nunca ultrapassar 180 caracteres. */
export function validWelcomeSubtitle(value:unknown):value is string{
 return typeof value==='string'&&value.trim().length<=180;
}
