/** Atividade informativa: clique explícito em "Ver cardápio", não presença online. */
export const MENU_VIEW_TTL_MS=120_000;

export function menuViewActive(
 viewedAt:string|null|undefined,
 occupiedId:string|null|undefined,
 tableStatus:string,
 pendingCount:number,
 serverNowMs:number
):boolean{
 if(!viewedAt||!occupiedId||tableStatus!=='ACTIVE'||pendingCount>0)return false;
 const time=Date.parse(viewedAt);
 if(!Number.isFinite(time)||!Number.isFinite(serverNowMs))return false;
 const age=serverNowMs-time;
 return age>=0&&age<MENU_VIEW_TTL_MS;
}
