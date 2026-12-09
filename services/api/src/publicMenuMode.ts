export const PUBLIC_MENU_MODES=['AUTO','EXTERNAL','NATIVE','BOTH','OFF'] as const;
export type PublicMenuMode=typeof PUBLIC_MENU_MODES[number];
export function validPublicMenuMode(value:unknown):value is PublicMenuMode{
 return typeof value==='string'&&(PUBLIC_MENU_MODES as readonly string[]).includes(value);
}
/** AUTO mantém o comportamento histórico. A ausência de um recurso nunca habilita outro explicitamente ocultado. */
export function publicMenuSelection(mode:unknown,menuUrl:unknown,nativeEnabled:boolean){
 const m=validPublicMenuMode(mode)?mode:'AUTO';
 const native=nativeEnabled&&(m==='AUTO'||m==='NATIVE'||m==='BOTH');
 const external=(m==='EXTERNAL'||m==='BOTH'||(m==='AUTO'&&!nativeEnabled))&&typeof menuUrl==='string'&&menuUrl.trim()?menuUrl:null;
 return {native,external};
}
export function publicNativeMenuAllowed(mode:unknown){return !validPublicMenuMode(mode)||mode==='AUTO'||mode==='NATIVE'||mode==='BOTH';}
