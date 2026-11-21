/** Ordem de apresentação dos cartões NFC. Não interfere na prioridade dos chamados. */
export const DEFAULT_NFC_BUTTON_ORDER=['MENU','WAITER','BILL','QUICK'] as const;
export type NfcButtonId=(typeof DEFAULT_NFC_BUTTON_ORDER)[number];

export function normalizeNfcButtonOrder(input:unknown):NfcButtonId[]|null{
 if(!Array.isArray(input)||input.length!==DEFAULT_NFC_BUTTON_ORDER.length)return null;
 const allowed=new Set<string>(DEFAULT_NFC_BUTTON_ORDER);
 const seen=new Set<string>();
 for(const item of input){
  if(typeof item!=='string'||!allowed.has(item)||seen.has(item))return null;
  seen.add(item);
 }
 return [...input] as NfcButtonId[];
}

export function parseNfcButtonOrder(raw:unknown):NfcButtonId[]{
 if(typeof raw!=='string'||raw.length>128)return [...DEFAULT_NFC_BUTTON_ORDER];
 try{return normalizeNfcButtonOrder(JSON.parse(raw))??[...DEFAULT_NFC_BUTTON_ORDER];}
 catch{return [...DEFAULT_NFC_BUTTON_ORDER];}
}
