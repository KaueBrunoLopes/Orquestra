/** Clube de Benefícios simplificado (decisões do proprietário, 06/12/2026). Regras puras, sem D1.
 * - Saldo = soma de um livro de pontos que só recebe linhas novas (vertice_club_ledger).
 * - Cada crédito é um lote com validade; resgates gastam primeiro o que vence antes.
 * - Pontos vencidos saem por uma linha EXPIRE, gravada antes de qualquer operação nova ou pelo Cron.
 * - Regra nova vale só para lançamentos novos: cada linha guarda a regra usada.
 */
export type ClubEarnMode='AMOUNT'|'VISIT'|'BOTH';
export type ClubKind='EARN'|'REDEEM'|'REVERSAL'|'EXPIRE'|'REMOVE';
export type ClubSettings={
 active:boolean;programName:string;earnMode:ClubEarnMode;pointsPerReal:number;
 visitPoints:number;validityMonths:number;rulesNote:string;
};
export const DEFAULT_CLUB_SETTINGS:Readonly<ClubSettings>=Object.freeze({
 active:false,programName:'Clube de Benefícios',earnMode:'AMOUNT',pointsPerReal:1,
 visitPoints:10,validityMonths:12,rulesNote:''
});
/** Valor máximo de uma compra pontuada (R$ 100.000,00): evita erro de digitação virar milhões de pontos. */
export const CLUB_MAX_AMOUNT_CENTS=10_000_000;
export const CLUB_EXPIRY_WARNING_DAYS=30;
export const CLUB_CODE_TTL_MS=10*60_000;
export const CLUB_CODE_MAX_ATTEMPTS=5;

export type LedgerEntry={
 id:string;seq:number;kind:ClubKind;points:number;delta:number;
 occurredAt:string;expiresAt:string|null;reversalOf:string|null;
 earnBasis?:'AMOUNT'|'VISIT'|null;visitDay?:string|null;redeemDay?:string|null;
};
export type Lot={id:string;remaining:number;expiresAt:string};
export type ClubState={balance:number;seq:number;lots:Lot[]};

const clean=(s:string)=>s.trim().replace(/\s+/g,' ');
const bad=(s:string)=>/[\u0000-\u001f\u007f<>]/.test(s);
const int=(v:unknown,min:number,max:number):v is number=>Number.isSafeInteger(v)&&(v as number)>=min&&(v as number)<=max;

export function normalizeClubSettings(raw:unknown):ClubSettings|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const r=raw as Record<string,unknown>;
 if(typeof r.active!=='boolean'||typeof r.programName!=='string'||typeof r.rulesNote!=='string')return null;
 if(r.earnMode!=='AMOUNT'&&r.earnMode!=='VISIT'&&r.earnMode!=='BOTH')return null;
 if(!int(r.pointsPerReal,1,100)||!int(r.visitPoints,1,10000)||!int(r.validityMonths,1,60))return null;
 const programName=clean(r.programName),rulesNote=r.rulesNote.trim();
 if(programName.length<3||programName.length>60||bad(programName))return null;
 if(rulesNote.length>600||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/.test(rulesNote))return null;
 return {active:r.active,programName,earnMode:r.earnMode,pointsPerReal:r.pointsPerReal,
  visitPoints:r.visitPoints,validityMonths:r.validityMonths,rulesNote};
}
/** Mudou algo que altera quantos pontos se ganha ou quando vencem: nova versão do regulamento. */
export function rulesChanged(a:ClubSettings,b:ClubSettings):boolean{
 return a.earnMode!==b.earnMode||a.pointsPerReal!==b.pointsPerReal||a.visitPoints!==b.visitPoints||
  a.validityMonths!==b.validityMonths||a.rulesNote!==b.rulesNote;
}
export type RewardInput={name:string;description:string;pointsCost:number;active:boolean};
export function normalizeReward(raw:unknown):RewardInput|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const r=raw as Record<string,unknown>;
 if(typeof r.name!=='string'||typeof r.description!=='string'||typeof r.active!=='boolean'||!int(r.pointsCost,1,1_000_000))return null;
 const name=clean(r.name),description=clean(r.description);
 if(name.length<2||name.length>60||bad(name)||description.length>200||bad(description))return null;
 return {name,description,pointsCost:r.pointsCost,active:r.active};
}
export function normalizeReference(raw:unknown):string|null|undefined{
 if(raw===undefined||raw===null||raw==='')return null;
 if(typeof raw!=='string')return undefined;
 const value=clean(raw);
 if(!value)return null;
 return value.length<=40&&!bad(value)?value:undefined;
}
export function normalizeOperationId(raw:unknown):string|null{
 return typeof raw==='string'&&/^[A-Za-z0-9_-]{16,64}$/.test(raw)?raw:null;
}
export function normalizeReason(raw:unknown):string|null{
 if(typeof raw!=='string')return null;
 const value=clean(raw);
 return value.length>=3&&value.length<=200&&!bad(value)?value:null;
}
export function normalizeRedeemCode(raw:unknown):string|null{
 if(typeof raw!=='string')return null;
 const value=raw.replace(/\s/g,'');
 return /^\d{6}$/.test(value)?value:null;
}
/** Pontos por compra: arredonda para baixo (decisão de simplificação). */
export function pointsForAmount(amountCents:number,pointsPerReal:number):number{
 if(!int(amountCents,1,CLUB_MAX_AMOUNT_CENTS)||!int(pointsPerReal,1,100))return 0;
 return Math.floor(amountCents*pointsPerReal/100);
}
/** Validade em meses de calendário, em UTC (o dia exato só muda por fuso nas últimas horas). */
export function addMonths(iso:string,months:number):string{
 const d=new Date(iso);
 const day=d.getUTCDate();
 d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);
 const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
 d.setUTCDate(Math.min(day,last));
 return d.toISOString();
}
/** Dia local do restaurante (AAAA-MM-DD) para os limites "1 por dia". */
export function localDay(iso:string,timezone:string):string{
 try{
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(iso));
  const get=(t:string)=>parts.find(p=>p.type===t)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
 }catch{return iso.slice(0,10);}
}
function byExpiry(a:Lot,b:Lot){return a.expiresAt<b.expiresAt?-1:a.expiresAt>b.expiresAt?1:0;}
function consume(lots:Lot[],points:number){
 let left=points;
 for(const lot of [...lots].sort(byExpiry)){
  if(left<=0)break;
  const take=Math.min(lot.remaining,left);lot.remaining-=take;left-=take;
 }
 if(left>0)throw new Error('VERTICE_CLUB_REPLAY_NEGATIVE');
}
/** Reconstrói os lotes a partir do livro. Lança erro se o livro estiver incoerente. */
export function replayLedger(entries:readonly LedgerEntry[]):ClubState{
 const sorted=[...entries].sort((a,b)=>a.seq-b.seq);
 const lots:Lot[]=[];const byId=new Map<string,LedgerEntry>();
 let balance=0,seq=0;
 for(const e of sorted){
  if(e.seq!==seq+1)throw new Error('VERTICE_CLUB_REPLAY_GAP');
  seq=e.seq;byId.set(e.id,e);
  if(e.kind==='EARN'){
   if(!e.expiresAt)throw new Error('VERTICE_CLUB_REPLAY_EXPIRY');
   lots.push({id:e.id,remaining:e.points,expiresAt:e.expiresAt});
  }else if(e.kind==='REDEEM')consume(lots.filter(l=>l.expiresAt>e.occurredAt),e.points);
  else if(e.kind==='EXPIRE'){
   const due=lots.filter(l=>l.expiresAt<=e.occurredAt&&l.remaining>0);
   const total=due.reduce((s,l)=>s+l.remaining,0);
   if(total!==e.points)throw new Error('VERTICE_CLUB_REPLAY_EXPIRE');
   for(const l of due)l.remaining=0;
  }else if(e.kind==='REMOVE'){for(const l of lots)l.remaining=0;}
  else if(e.kind==='REVERSAL'){
   const original=e.reversalOf?byId.get(e.reversalOf):undefined;
   if(!original)throw new Error('VERTICE_CLUB_REPLAY_REVERSAL');
   if(original.kind==='EARN'){
    const lot=lots.find(l=>l.id===original.id);
    if(!lot||lot.remaining<e.points)throw new Error('VERTICE_CLUB_REPLAY_REVERSAL');
    lot.remaining-=e.points;
   }else if(original.kind==='REDEEM'){
    if(!e.expiresAt)throw new Error('VERTICE_CLUB_REPLAY_EXPIRY');
    lots.push({id:e.id,remaining:e.points,expiresAt:e.expiresAt});
   }else throw new Error('VERTICE_CLUB_REPLAY_REVERSAL');
  }
  balance+=e.delta;
  if(balance<0)throw new Error('VERTICE_CLUB_REPLAY_NEGATIVE');
 }
 const lotSum=lots.reduce((s,l)=>s+l.remaining,0);
 if(lotSum!==balance)throw new Error('VERTICE_CLUB_REPLAY_MISMATCH');
 return {balance,seq,lots:lots.filter(l=>l.remaining>0)};
}
export function dueExpiry(state:ClubState,nowIso:string):number{
 return state.lots.filter(l=>l.expiresAt<=nowIso).reduce((s,l)=>s+l.remaining,0);
}
export function nextExpiry(state:ClubState,nowIso?:string):string|null{
 const lots=state.lots.filter(l=>l.remaining>0&&(!nowIso||l.expiresAt>nowIso)).sort(byExpiry);
 return lots[0]?.expiresAt??null;
}
/** Pontos que vencem nos próximos 30 dias (aviso na área do cliente). */
export function expiringSoon(state:ClubState,nowIso:string):{points:number;date:string|null}{
 const limit=new Date(Date.parse(nowIso)+CLUB_EXPIRY_WARNING_DAYS*86_400_000).toISOString();
 const lots=state.lots.filter(l=>l.expiresAt>nowIso&&l.expiresAt<=limit).sort(byExpiry);
 return {points:lots.reduce((s,l)=>s+l.remaining,0),date:lots[0]?.expiresAt??null};
}
/** Saldo disponível agora: ignora o que já venceu e ainda não foi baixado pelo Cron. */
export function availableNow(state:ClubState,nowIso:string):number{
 return state.balance-dueExpiry(state,nowIso);
}
export type PlannedEntry={kind:ClubKind;points:number;delta:number;expiresAt:string|null;seq:number;balanceAfter:number};
/** Antes de cada operação: linha EXPIRE para o que venceu (se houver), depois a operação.
 * Retorna as linhas na ordem e o estado final; lança 'CLUB_INSUFFICIENT_POINTS' sem saldo. */
export function planOperation(state:ClubState,nowIso:string,op:{kind:'EARN'|'REDEEM'|'REVERSAL'|'REMOVE';points:number;expiresAt?:string|null;reversesEarn?:{id:string}}):{entries:PlannedEntry[];final:ClubState}{
 const lots=state.lots.map(l=>({...l}));
 const entries:PlannedEntry[]=[];
 let balance=state.balance,seq=state.seq;
 const due=lots.filter(l=>l.expiresAt<=nowIso&&l.remaining>0);
 const expired=due.reduce((s,l)=>s+l.remaining,0);
 if(expired>0){
  for(const l of due)l.remaining=0;
  balance-=expired;seq+=1;
  entries.push({kind:'EXPIRE',points:expired,delta:-expired,expiresAt:null,seq,balanceAfter:balance});
 }
 if(op.kind==='EARN'||op.kind==='REVERSAL'&&!op.reversesEarn){
  if(!op.expiresAt||op.points<1)throw new Error('CLUB_INVALID_POINTS');
  balance+=op.points;seq+=1;
  lots.push({id:'pending:'+seq,remaining:op.points,expiresAt:op.expiresAt});
  entries.push({kind:op.kind,points:op.points,delta:op.points,expiresAt:op.expiresAt,seq,balanceAfter:balance});
 }else if(op.kind==='REVERSAL'&&op.reversesEarn){
  const lot=lots.find(l=>l.id===op.reversesEarn!.id);
  if(!lot||lot.remaining<op.points)throw new Error('CLUB_POINTS_ALREADY_USED');
  lot.remaining-=op.points;balance-=op.points;seq+=1;
  entries.push({kind:'REVERSAL',points:op.points,delta:-op.points,expiresAt:null,seq,balanceAfter:balance});
 }else if(op.kind==='REDEEM'){
  if(op.points<1)throw new Error('CLUB_INVALID_POINTS');
  if(balance<op.points)throw new Error('CLUB_INSUFFICIENT_POINTS');
  consume(lots,op.points);balance-=op.points;seq+=1;
  entries.push({kind:'REDEEM',points:op.points,delta:-op.points,expiresAt:null,seq,balanceAfter:balance});
 }else if(op.kind==='REMOVE'){
  if(balance>0){
   for(const l of lots)l.remaining=0;
   const removed=balance;balance=0;seq+=1;
   entries.push({kind:'REMOVE',points:removed,delta:-removed,expiresAt:null,seq,balanceAfter:0});
  }
 }
 return {entries,final:{balance,seq,lots:lots.filter(l=>l.remaining>0)}};
}
/** Telefone mascarado para listas: só os 4 últimos dígitos. */
export function maskPhone(phone:string):string{
 const digits=phone.replace(/\D/g,'');
 return digits.length>=4?'••••'+digits.slice(-4):'••••';
}
export function whatsappRedeemUrl(phone:string,programName:string,rewardName:string,code:string):string{
 const digits=phone.replace(/\D/g,'');
 const text=`${programName}: seu código para resgatar "${rewardName}" é ${code}. Informe ao atendente. Válido por 10 minutos. Se você não pediu, ignore esta mensagem.`;
 return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
export function createRedeemCode(random:(n:number)=>Uint8Array=n=>crypto.getRandomValues(new Uint8Array(n))):string{
 // Rejeição de viés: aceita só valores abaixo do maior múltiplo de 1.000.000 em 32 bits.
 const limit=Math.floor(0x1_0000_0000/1_000_000)*1_000_000;
 for(;;){
  const b=random(4);const v=((b[0]<<24)>>>0)+(b[1]<<16)+(b[2]<<8)+b[3];
  if(v<limit)return String(v%1_000_000).padStart(6,'0');
 }
}

/** Mensagens que a equipe envia pelo WhatsApp do próprio restaurante (link wa.me, sem custo e sem envio automático).
 * Só assuntos do Clube (saldo, vencimento, recompensas): nada de marketing (decisão de 06/12/2026, finalidade LGPD). */
export const CLUB_MESSAGE_KINDS=['BALANCE','EXPIRING','REWARDS'] as const;
export type ClubMessageKind=typeof CLUB_MESSAGE_KINDS[number];
export function isClubMessageKind(v:unknown):v is ClubMessageKind{return typeof v==='string'&&(CLUB_MESSAGE_KINDS as readonly string[]).includes(v);}
export function clubDateLabel(iso:string,timeZone:string):string{
 try{return new Intl.DateTimeFormat('pt-BR',{timeZone,day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(iso));}
 catch{return new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(iso));}
}
const pts=(n:number)=>`${n.toLocaleString('pt-BR')} ${n===1?'ponto':'pontos'}`;
/** Texto da mensagem, ou null quando não há o que avisar (sem pontos vencendo, nenhuma recompensa ao alcance). */
export function clubMessageText(kind:ClubMessageKind,a:{programName:string;name:string;balance:number;
 expiring:{points:number;date:string|null};rewards:readonly {name:string;pointsCost:number}[];timeZone:string}):string|null{
 const first=a.name.trim().split(/\s+/)[0]||'tudo bem';
 const hello=`Olá, ${first}!`;
 if(kind==='BALANCE'){
  const soon=a.expiring.points>0&&a.expiring.date?` Atenção: ${pts(a.expiring.points)} vencem em ${clubDateLabel(a.expiring.date,a.timeZone)}.`:'';
  return `${hello} Você tem ${pts(a.balance)} no ${a.programName}.${soon} Até a próxima visita!`;
 }
 if(kind==='EXPIRING'){
  if(!(a.expiring.points>0&&a.expiring.date))return null;
  return `${hello} ${pts(a.expiring.points)} do seu saldo no ${a.programName} vencem em ${clubDateLabel(a.expiring.date,a.timeZone)}. Aproveite para trocar na sua próxima visita.`;
 }
 const ready=a.rewards.filter(r=>r.pointsCost<=a.balance).slice(0,5);
 if(!ready.length)return null;
 return `${hello} Com seus ${pts(a.balance)} no ${a.programName} você já pode trocar por: ${ready.map(r=>r.name).join(', ')}. É só pedir ao atendente na próxima visita.`;
}
export function whatsappMessageUrl(phone:string,text:string):string{
 return `https://wa.me/${phone.replace(/\D/g,'')}?text=${encodeURIComponent(text)}`;
}
/** Busca na lista do Clube: nome (sem acento, sem caixa) ou parte do número. null = termo curto demais. */
export function clubSearchMatcher(raw:string):((name:string,phone:string)=>boolean)|null{
 const q=raw.trim();if(!q||q.length>60)return null;
 const fold=(s:string)=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
 const digits=q.replace(/\D/g,''),letters=fold(q.replace(/[\d\s()+\-.]/g,''));
 if(letters.length>=2){const words=fold(q).split(/\s+/).filter(Boolean);return name=>{const n=fold(name);return words.every(w=>n.includes(w));};}
 if(digits.length>=3)return (_name,phone)=>phone.replace(/\D/g,'').includes(digits);
 return null;
}
