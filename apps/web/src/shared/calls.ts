/** Chamados inteligentes (E5, 06/12/2026): setor, prazo e urgência de cada chamado, e a ordem da fila.
 * Atrasado = passou do prazo do item. A fila mostra primeiro os atrasados, depois os urgentes, depois a ordem de sempre
 * (conta, garçom, pedidos rápidos, do mais antigo para o mais novo). */
export type CallSector='SALAO'|'BAR'|'COZINHA'|'CAIXA';
export type CallRouting={sector:CallSector;slaMinutes:number;urgent:boolean};
export const CALL_SECTORS:readonly CallSector[]=['SALAO','BAR','COZINHA','CAIXA'];
export const SECTOR_LABEL:Record<CallSector,string>={SALAO:'Salão',BAR:'Bar',COZINHA:'Cozinha',CAIXA:'Caixa'};
export const DEFAULT_SLA=5;
type Call={type:string;createdAt?:string;created_at?:string}&Partial<CallRouting>;
const created=(c:Call)=>c.createdAt??c.created_at??'';
export function routingOf(c:Call):CallRouting{
 return {sector:c.sector&&CALL_SECTORS.includes(c.sector)?c.sector:c.type==='BILL'?'CAIXA':'SALAO',slaMinutes:c.slaMinutes&&c.slaMinutes>0?c.slaMinutes:DEFAULT_SLA,urgent:!!c.urgent};
}
/** Minutos além do prazo (0 = dentro do prazo). */
export function lateMinutes(c:Call,nowMs:number):number{
 const waited=(nowMs-Date.parse(created(c)))/60000;
 return Number.isFinite(waited)?Math.max(0,Math.floor(waited-routingOf(c).slaMinutes)):0;
}
export const isLate=(c:Call,nowMs:number)=>(nowMs-Date.parse(created(c)))/60000>=routingOf(c).slaMinutes;
const typeRank=(t:string)=>t==='BILL'?0:t==='WAITER'?1:2;
export function sortCalls<T extends Call>(calls:readonly T[],nowMs:number):T[]{
 return [...calls].sort((a,b)=>Number(isLate(b,nowMs))-Number(isLate(a,nowMs))||Number(routingOf(b).urgent)-Number(routingOf(a).urgent)
  ||typeRank(a.type)-typeRank(b.type)||created(a).localeCompare(created(b)));
}
/** Evento em tempo real: só aceita valores válidos; o resto fica no padrão até a próxima conferência. */
export function routingFromPayload(type:string,p:Record<string,unknown>):Partial<CallRouting>{
 const out:Partial<CallRouting>={};
 if(typeof p.sector==='string'&&CALL_SECTORS.includes(p.sector as CallSector))out.sector=p.sector as CallSector;
 else if(type==='BILL')out.sector='CAIXA';
 if(Number.isInteger(p.slaMinutes)&&Number(p.slaMinutes)>=1&&Number(p.slaMinutes)<=60)out.slaMinutes=Number(p.slaMinutes);
 if(p.urgent===true)out.urgent=true;
 return out;
}
