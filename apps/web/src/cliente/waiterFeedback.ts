/** Avisos NFC por ocupação, sem revelar identidade ou pedidos de outras pessoas. */
export function waiterStatusMessage(
 pendingForTable:boolean,
 pendingForThisClient:boolean,
 lastConfirmation:string=''
):string {
 if(!pendingForTable)return '';
 if(lastConfirmation)return lastConfirmation;
 return pendingForThisClient
  ?'Garçom solicitado! Nossa equipe já foi avisada e logo irá até a mesa.'
  :'Esta mesa já chamou o garçom. Nossa equipe foi avisada e logo irá até vocês.';
}
