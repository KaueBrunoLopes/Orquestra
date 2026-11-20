/** Preferência operacional compartilhada: AUTO para até 12 mesas, COMPACT acima disso. */
export const AUTO_COMPACT_MIN_TABLES=13;
export type TableViewMode='AUTO'|'COMFORTABLE'|'COMPACT';
export type EffectiveTableView='COMFORTABLE'|'COMPACT';

export function isTableViewMode(value:unknown):value is TableViewMode{
 return value==='AUTO'||value==='COMFORTABLE'||value==='COMPACT';
}

export function resolveTableViewMode(preference:TableViewMode,tableCount:number):EffectiveTableView{
 if(preference==='COMFORTABLE'||preference==='COMPACT')return preference;
 return tableCount>=AUTO_COMPACT_MIN_TABLES?'COMPACT':'COMFORTABLE';
}

/** Exibe exclusivamente o tempo de um chamado pendente, não o tempo de ocupação. */
export function compactWaitTimeLabel(createdAt:string,serverNowMs:number):string{
 const start=Date.parse(createdAt);
 if(!Number.isFinite(start)||!Number.isFinite(serverNowMs))return '—';
 const seconds=Math.max(0,Math.floor((serverNowMs-start)/1000));
 if(seconds<60)return seconds+' s';
 if(seconds<3600)return Math.floor(seconds/60)+' min';
 const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60);
 return hours+' h'+(minutes?' '+minutes+' m':'');
}
