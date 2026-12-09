// Confirmação no padrão Blue Gray (UX6, 07/12/2026), no lugar do window.confirm do navegador.
// A janela entra dentro do painel aberto (/restaurante, /equipe, Admin, fila) para herdar as cores e o modo escuro.
// Esc, "Cancelar" e tocar fora respondem "não". Ações perigosas ganham botão vermelho e o foco começa em "Cancelar".
import './confirmDialog.css';

export type ConfirmOptions={confirmLabel?:string;cancelLabel?:string;danger?:boolean};

const DANGER=/\b(EXCLUIR|excluir|Remover|remover|Revogar|revogar|Desativar|desativar|Suspender|Substituir|Encerrar|encerrar|ENCERRAR|Invalidar|INVALIDAR|Descartar|descartar|Sair da fila|liberar a mesa|Liberar a mesa|TODAS)\b/;

function host():HTMLElement{
 return document.querySelector<HTMLElement>('.restaurant-portal,.staff-app,[data-ui="blue-gray"]')||document.body;
}

export function askConfirm(message:string,options:ConfirmOptions={}):Promise<boolean>{
 const danger=options.danger??DANGER.test(message);
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');
  dialog.className='ui-confirm'+(danger?' is-danger':'');
  dialog.setAttribute('aria-label','Confirmação');
  const text=document.createElement('p');
  text.className='ui-confirm-text';
  text.textContent=message;
  const actions=document.createElement('div');
  actions.className='ui-confirm-actions';
  const cancel=document.createElement('button');
  cancel.type='button';cancel.className='ui-confirm-cancel';cancel.textContent=options.cancelLabel||'Cancelar';
  const ok=document.createElement('button');
  ok.type='button';ok.className='ui-confirm-ok';ok.textContent=options.confirmLabel||'Confirmar';
  actions.append(cancel,ok);
  dialog.append(text,actions);
  let done=false;
  const finish=(value:boolean)=>{
   if(done)return;done=true;
   if(dialog.open)dialog.close();
   dialog.remove();
   resolve(value);
  };
  cancel.addEventListener('click',()=>finish(false));
  ok.addEventListener('click',()=>finish(true));
  dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
  dialog.addEventListener('click',e=>{if(e.target===dialog)finish(false);});
  host().appendChild(dialog);
  if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
  (danger?cancel:ok).focus();
 });
}
