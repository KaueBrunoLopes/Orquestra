/** Indicador de MOVIMENTO, não presença online nem horário de funcionamento.
 * Sem Cron, WebSocket, polls no Worker ou alterações no estado do restaurante.
 * A contagem usa o último chamado disponível (garçom, conta ou solicitação rápida).
 */
export const RESTAURANT_IDLE_HOURS=3;
export const RESTAURANT_IDLE_MS=RESTAURANT_IDLE_HOURS*60*60*1000;
export type RestaurantActivity='IN_SERVICE'|'INACTIVE'|'SUSPENDED'|'UNKNOWN';
export function restaurantActivity(
 status:'ACTIVE'|'SUSPENDED',lastRequestAt:string|null|undefined,computedAt:string
):RestaurantActivity{
 if(status==='SUSPENDED')return 'SUSPENDED';
 const serverTime=Date.parse(computedAt);
 if(!Number.isFinite(serverTime))return 'UNKNOWN';
 if(lastRequestAt===null||lastRequestAt===undefined)return 'INACTIVE';
 const last=Date.parse(lastRequestAt);
 if(!Number.isFinite(last)||last>serverTime+5*60*1000)return 'UNKNOWN';
 // Exatamente 3h sem chamado já é Inativo; a classificação não bloqueia atendimento.
 return serverTime-last<RESTAURANT_IDLE_MS?'IN_SERVICE':'INACTIVE';
}
export function lastRequestLabel(value:string|null|undefined){
 if(!value)return 'Nenhum chamado no histórico disponível';
 const date=new Date(value);
 if(!Number.isFinite(date.getTime()))return 'Data do último chamado indisponível';
 return 'Último chamado: '+date.toLocaleString('pt-BR',{
  day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'
 });
}
