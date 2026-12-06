/** E8 (06/12/2026): indicadores do restaurante. Só leitura e só contagens: nenhum nome, telefone ou mesa identificada.
 * Períodos móveis (24 h, 7 e 30 dias). Cada bloco aparece só quando o módulo de origem está ativo. */
export const INDICATOR_PERIODS=[1,7,30] as const;
export type IndicatorPeriod=typeof INDICATOR_PERIODS[number];
/** Chamado atendido dentro deste prazo conta como "no prazo" no resumo geral. */
export const INDICATOR_QUICK_MINUTES=5;
/** A fila guarda as entradas só por 2 dias (LGPD), então o bloco da fila nunca olha mais que isso. */
export const INDICATOR_WAITLIST_HOURS=48;

type Row=Record<string,unknown>;

export function parseIndicatorPeriod(value:string|null):IndicatorPeriod|null{
 if(value===null||value==='')return 7;
 const n=Number(value);
 return (INDICATOR_PERIODS as readonly number[]).includes(n)?n as IndicatorPeriod:null;
}

export function indicatorSince(nowIso:string,days:IndicatorPeriod):string{
 return new Date(Date.parse(nowIso)-days*86400000).toISOString();
}

/** Recebe contagens por hora UTC ('YYYY-MM-DDTHH') e devolve 24 posições na hora local do restaurante. */
export function localHourHistogram(rows:Row[],timeZone:string):number[]{
 const hours=new Array(24).fill(0) as number[];
 for(const row of rows){
  const key=String(row.hour??''),n=Number(row.n);
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}$/.test(key)||!(n>0))continue;
  const local=Number(new Intl.DateTimeFormat('en-US',{timeZone,hour:'2-digit',hourCycle:'h23'}).format(new Date(key+':00:00Z')));
  if(local>=0&&local<24)hours[local]+=n;
 }
 return hours;
}

/** Arredonda minutos para uma casa decimal; null quando não há base. */
export function roundMinutes(value:unknown):number|null{
 const n=Number(value);
 return value===null||value===undefined||!Number.isFinite(n)?null:Math.max(0,Math.round(n*10)/10);
}

export function percent(part:unknown,total:unknown):number|null{
 const p=Number(part),t=Number(total);
 return t>0&&Number.isFinite(p)?Math.round(p/t*100):null;
}

export function rankedLabels(rows:Row[],limit=5):{label:string;count:number}[]{
 return rows.map(r=>({label:String(r.label??''),count:Number(r.n)}))
  .filter(r=>r.label&&r.count>0)
  .sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'pt-BR'))
  .slice(0,limit);
}
