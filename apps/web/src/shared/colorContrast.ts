/** Aviso de contraste (06/12/2026): a escolha de cores é livre; isto só alerta, nunca impede salvar.
 *  Mesma fórmula do servidor (services/api/src/branding.ts). */
function luminance(color:string):number{
 const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
 return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
}
export function lowContrastOnWhite(color:string):boolean{
 if(!/^#[0-9a-fA-F]{6}$/.test(color))return false;
 return (1.05)/(luminance(color)+.05)<3;
}
