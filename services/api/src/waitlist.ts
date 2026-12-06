/** Fila de espera (E7, 06/12/2026). Funções puras; rotas em index.ts. */
export const WAITLIST_KEEP_DAYS=2;
export const WAITLIST_MAX_ACTIVE=100;
export type WaitlistJoin={name:string;partySize:number;phone:string|null};
const CONTROL=/[\u0000-\u001f\u007f<>]/;
/** Nome 2–40 sem marcação, 1–30 pessoas, telefone opcional só com dígitos (10 a 13, DDD obrigatório). */
export function normalizeWaitlistJoin(body:Record<string,unknown>):WaitlistJoin|null{
 const name=typeof body.name==='string'?body.name.trim().replace(/\s+/g,' '):'';
 if(name.length<2||name.length>40||CONTROL.test(name))return null;
 const partySize=body.partySize;
 if(!Number.isInteger(partySize)||Number(partySize)<1||Number(partySize)>30)return null;
 let phone:string|null=null;
 if(body.phone!==undefined&&body.phone!==null&&body.phone!==''){
  if(typeof body.phone!=='string')return null;
  const digits=body.phone.replace(/\D/g,'');
  if(digits.length<10||digits.length>13)return null;
  phone=digits;
 }
 return {name,partySize:Number(partySize),phone};
}
export const WAITLIST_ACTIONS={call:{from:['WAITING','CALLED'],to:'CALLED'},seat:{from:['WAITING','CALLED'],to:'SEATED'},remove:{from:['WAITING','CALLED'],to:'REMOVED'}} as const;
export type WaitlistAction=keyof typeof WAITLIST_ACTIONS;
/** Link do WhatsApp para a equipe avisar o cliente (telefone brasileiro sem 55 ganha o código do país). */
export function waitlistWhatsapp(phone:string|null,restaurant:string):string|null{
 if(!phone)return null;
 const full=phone.length<=11?'55'+phone:phone;
 return 'https://wa.me/'+full+'?text='+encodeURIComponent(`Olá! Sua mesa no ${restaurant} está pronta. Pode vir até a recepção.`);
}
