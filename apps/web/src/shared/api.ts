export class ApiError extends Error {
  constructor(public status:number,public code:string,message:string){super(message);}
}
export async function api<T>(path:string,init:RequestInit={}):Promise<T> {
  let response:Response;
  const headers=new Headers(init.headers);
  if(init.body&&!headers.has('content-type'))headers.set('content-type','application/json');
  try{response=await fetch(`/api/v1${path}`,{credentials:'same-origin',cache:'no-store',...init,headers});}
  catch{throw new ApiError(0,'CONNECTION_UNAVAILABLE','Sem conexão com o servidor.');}
  if(!response.ok){
    const value=await response.json().catch(()=>null);
    throw new ApiError(response.status,value?.error?.code||'UNEXPECTED_ERROR',value?.error?.message||'Não foi possível concluir a operação.');
  }
  if(response.status===204)return undefined as T;
  return response.json() as Promise<T>;
}
export const post=<T,>(path:string,body:unknown,extraHeaders:Record<string,string>={})=>api<T>(path,{method:'POST',headers:extraHeaders,body:JSON.stringify(body)});
export const patch=<T,>(path:string,body:unknown)=>api<T>(path,{method:'PATCH',body:JSON.stringify(body)});
export const localized=(time:string)=>new Date(time).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
export const humanError=(e:unknown)=>{
  if(e instanceof ApiError){
    const texts:Record<string,string>={VERTICE_FINANCIAL_RECONCILIATION:'Reconcilie os recebimentos com o caixa antes de transferir. Pagamentos ou baixas ainda vinculados à comanda não são movidos automaticamente.',VERTICE_FINANCIAL_CONFLICT:'Confira o saldo e a produção antes de concluir a operação.',MODULE_DEPENDENCY_REQUIRED:'Pedidos precisam de cardápio, equipe individual e cozinha digital. Caixa exige pedidos; impressão exige cozinha digital.',MODULE_REVISION_CONFLICT:'Os recursos ou a situação do restaurante mudaram. Reabra as configurações e confira antes de salvar.',MODULE_OCCUPANCIES_OPEN:'Encerre os atendimentos e comandas antes de alterar os módulos operacionais.',MODULE_STAFF_KEYS_REQUIRED:'Configure as chaves de segurança da equipe no ambiente antes da ativação.',MODULE_MANAGER_REQUIRED:'Prepare um gerente com MFA e um aparelho autorizado antes de ativar pedidos.',VERTICE_CHECK_OPEN:'Encerre a comanda no caixa da Equipe antes de liberar a mesa, bloquear, desativar ou arquivar. Mesmo sem consumo, o encerramento deve ser autorizado.',TABLE_BLOCKED:'Esta mesa está temporariamente indisponível.',TAG_INVALID:'Tag NFC não reconhecida.',CLIENT_SESSION_REVOKED:'Seu acesso anterior foi encerrado. Aproxime novamente o celular da tag.',CLIENT_SESSION_TAG_BLOCKED:'Esta mesa está temporariamente indisponível. O atendimento será retomado após a reativação.',CLIENT_TABLE_MISMATCH:'Esta aba está vinculada a outra mesa. Abra novamente a tag NFC desta mesa.',DEVICE_LIMIT_REACHED:'O limite de três dispositivos foi atingido. Encerre uma sessão existente.',AUTH_EXPIRED:'Sua sessão expirou. Entre novamente.',INVALID_CREDENTIALS:'Credenciais inválidas.',MFA_REQUIRED:'Digite seu código de autenticação.',HISTORY_EXPIRED:'Esse mês já saiu do período disponível.',RATE_LIMITED:'Muitas tentativas. Tente novamente mais tarde.',CANONICAL_DOMAIN_NOT_CONFIGURED:'Antes de emitir tags, configure um domínio público HTTPS permanente.',INVALID_RESTAURANT_BRANDING:'Revise nome, links HTTPS, mensagem e cores. A cor principal precisa contrastar com branco, e a de apoio com texto escuro.',RESTAURANT_SETUP_INCOMPLETE:'Antes de ativar, cadastre uma credencial, uma mesa ativa e uma tag NFC ativa.',TIMEZONE_LOCKED:'O fuso não pode ser alterado após registrar chamados. Contate o suporte para migração planejada.',TABLE_LABEL_EXISTS:'Já existe uma mesa com essa identificação neste restaurante.',TABLE_NOT_ACTIVE:'A mesa não está ativa para esta operação.',TABLE_NOT_BLOCKED:'A mesa não está bloqueada.',TABLE_ALREADY_DISABLED:'Esta mesa já está desativada.',TABLE_NOT_DISABLED:'A mesa não está desativada.',TABLE_STATE_CONFLICT:'O estado da mesa mudou. Atualize a página e tente novamente.',TAG_ALREADY_BLOCKED:'Esta tag já está bloqueada.',TAG_NOT_BLOCKED:'Esta tag não está bloqueada.',TAG_RETIRED:'Esta tag foi retirada definitivamente e não pode ser reativada.',TAG_STATE_CONFLICT:'O estado da tag mudou. Atualize a página e tente novamente.',WEAK_NEW_PASSWORD:'Use uma senha de 14 a 128 caracteres, com pelo menos uma letra e um número.',PASSWORD_CONFIRMATION_MISMATCH:'A confirmação não corresponde à nova senha.',INVALID_CURRENT_PASSWORD:'Senha atual incorreta.',PASSWORD_UNCHANGED:'A nova senha precisa ser diferente da anterior.',PASSWORD_UPDATE_CONFLICT:'A senha foi modificada por outra sessão. Entre novamente e revise os dados.',SESSION_NOT_ACTIVE:'Esta sessão já foi encerrada ou expirou.',INVALID_AUDIT_FILTER:'Revise os filtros de auditoria informados.',TABLE_DELETE_CONFIRMATION:'Confirme a identificação exata da mesa.',RESTAURANT_DELETE_CONFIRMATION:'Confirme o identificador exato do restaurante.',RESTAURANT_STATE_CONFLICT:'O restaurante já foi excluído ou seu estado mudou. Atualize a listagem.'};
    return texts[e.code]||e.message;
  }
  return 'Ocorreu um erro inesperado.';
};
export const makeIdempotency=()=>crypto.randomUUID();
