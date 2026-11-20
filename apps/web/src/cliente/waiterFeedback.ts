/** Mensagens por tipo de chamado e por ocupação, sem identificar outras pessoas. */
export type ServiceType='WAITER'|'BILL';
export function serviceStatusMessage(
 type:ServiceType,
 pendingForTable:boolean,
 pendingForThisClient:boolean,
 lastConfirmation:string=''
):string {
 if(!pendingForTable)return '';
 if(lastConfirmation)return lastConfirmation;
 if(type==='BILL'){
  return pendingForThisClient
   ?'Conta solicitada! Nossa equipe já foi avisada e logo levará a conta.'
   :'Esta mesa já pediu a conta. Nossa equipe foi avisada e logo a levará.';
 }
 return pendingForThisClient
  ?'Garçom solicitado! Nossa equipe já foi avisada e logo irá até a mesa.'
  :'Esta mesa já chamou o garçom. Nossa equipe foi avisada e logo irá até vocês.';
}
/** Compatibilidade com testes anteriores do aviso de garçom. */
export function waiterStatusMessage(pendingForTable:boolean,pendingForThisClient:boolean,lastConfirmation=''):string {
 return serviceStatusMessage('WAITER',pendingForTable,pendingForThisClient,lastConfirmation);
}
