/** Campanhas da página do cliente (E6, 06/12/2026): cartão com título, texto e foto opcional, mostrado só nos dias,
 * no horário e nas mesas escolhidos pelo restaurante. "Quero aproveitar" vira chamado para a equipe (id `cp_<campanha>`).
 * Sem preço calculado nem cupom: o restaurante aplica a oferta no próprio caixa. */
import {safeSocialUrl} from './guestContent.ts';
export type Campaign={id:string;enabled:boolean;title:string;text:string;photoUrl?:string;days:number[];start:string;end:string;tables:string[];interest:boolean};
export type PublicCampaign={id:string;title:string;text:string;photoUrl?:string;interest:boolean};
export const CAMPAIGN_LIMIT=6;
const TABLE_LIMIT=60;
const HHMM=/^([01]\d|2[0-3]):[0-5]\d$/;
const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,max:number):string|null=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u001f\u007f<>]/.test(v)?v.trim().replace(/\s+/g,' '):null;
export function normalizeCampaigns(input:unknown):Campaign[]|null{
 if(!Array.isArray(input)||input.length>CAMPAIGN_LIMIT)return null;
 const ids=new Set<string>(),out:Campaign[]=[];
 for(const raw of input){
  if(!isRecord(raw)||typeof raw.id!=='string'||!/^cmp_[A-Za-z0-9_-]{6,40}$/.test(raw.id)||ids.has(raw.id))return null;
  if(typeof raw.enabled!=='boolean'||typeof raw.interest!=='boolean')return null;
  const title=text(raw.title,60),body=text(raw.text,160),photo=raw.photoUrl===undefined?'':text(raw.photoUrl,500);
  if(title===null||title.length<2||body===null||photo===null||!safeSocialUrl(photo,'website'))return null;
  if(!Array.isArray(raw.days)||!raw.days.length||raw.days.length>7||raw.days.some(d=>!Number.isInteger(d)||d<0||d>6))return null;
  const days=[...new Set(raw.days as number[])].sort((a,b)=>a-b);
  if(typeof raw.start!=='string'||typeof raw.end!=='string'||!HHMM.test(raw.start)||!HHMM.test(raw.end)||raw.start>=raw.end)return null;
  if(!Array.isArray(raw.tables)||raw.tables.length>TABLE_LIMIT)return null;
  const tables:string[]=[];
  for(const t of raw.tables){const label=text(t,40);if(!label)return null;if(!tables.some(x=>x.toLocaleLowerCase('pt-BR')===label.toLocaleLowerCase('pt-BR')))tables.push(label);}
  ids.add(raw.id);
  const item:Campaign={id:raw.id,enabled:raw.enabled,title,text:body,days,start:raw.start,end:raw.end,tables,interest:raw.interest};
  if(photo)item.photoUrl=photo;
  out.push(item);
 }
 return JSON.stringify(out).length<=12000?out:null;
}
export function parseCampaigns(raw:unknown):Campaign[]{
 if(typeof raw!=='string'||raw.length>12000)return [];
 try{return normalizeCampaigns(JSON.parse(raw))??[];}catch{return [];}
}
/** O minuto final conta: 11:00–15:00 vale até 15:00:59; 00:00–23:59 vale o dia todo. */
/** Dia da semana (0 = domingo) e hora local no fuso do restaurante. */
export function localClock(at:Date,timeZone:string):{day:number;time:string}{
 let parts:Intl.DateTimeFormatPart[];
 try{parts=new Intl.DateTimeFormat('en-US',{timeZone,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(at);}
 catch{parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(at);}
 const get=(t:string)=>parts.find(p=>p.type===t)?.value??'';
 return {day:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(get('weekday')),time:`${get('hour')}:${get('minute')}`};
}
export function isCampaignActive(c:Campaign,at:Date,timeZone:string,tableLabel:string):boolean{
 if(!c.enabled)return false;
 const {day,time}=localClock(at,timeZone);
 if(!c.days.includes(day)||time<c.start||time>c.end)return false;
 return !c.tables.length||c.tables.some(t=>t.toLocaleLowerCase('pt-BR')===tableLabel.toLocaleLowerCase('pt-BR'));
}
/** No máximo 3 cartões ao mesmo tempo, na ordem cadastrada. */
export function activeCampaigns(list:Campaign[],at:Date,timeZone:string,tableLabel:string):PublicCampaign[]{
 return list.filter(c=>isCampaignActive(c,at,timeZone,tableLabel)).slice(0,3)
  .map(c=>({id:c.id,title:c.title,text:c.text,interest:c.interest,...(c.photoUrl?{photoUrl:c.photoUrl}:{})}));
}
/** Rótulo do chamado para a equipe (limite de 42 caracteres da fila). */
export function interestLabel(prefix:'Campanha'|'Interesse',name:string):string{
 const full=`${prefix}: ${name}`;
 return full.length<=42?full:name.slice(0,42).trim();
}
