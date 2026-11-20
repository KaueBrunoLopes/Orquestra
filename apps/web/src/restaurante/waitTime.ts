/** Tempo de espera operacional: relógio calibrado pelo serverTime do snapshot D1. */
export function serverClockOffset(serverTime:string,receivedAtMs:number):number {
 const timestamp=Date.parse(serverTime);
 return Number.isFinite(timestamp)&&Number.isFinite(receivedAtMs)?timestamp-receivedAtMs:0;
}
export function waitTimeLabel(createdAt:string,serverNowMs:number):string {
 const started=Date.parse(createdAt);
 if(!Number.isFinite(started)||!Number.isFinite(serverNowMs))return 'Tempo indisponível';
 const elapsed=Math.max(0,Math.floor((serverNowMs-started)/1000));
 const hours=Math.floor(elapsed/3600),minutes=Math.floor((elapsed%3600)/60),seconds=elapsed%60;
 if(hours>0)return `Aguardando há ${hours} h ${minutes} min`;
 if(minutes>0)return `Aguardando há ${minutes} min ${String(seconds).padStart(2,'0')} s`;
 return `Aguardando há ${seconds} s`;
}
