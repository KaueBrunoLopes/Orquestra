import {api} from './shared/api';
import type {PublicInfo} from './cliente/Cliente';
// A página pública nunca precisa carregar Admin, restaurante, equipe ou fila.
// O GET público (somente leitura) começa junto com os chunks do cliente.
const path=window.location.pathname;
// Fontes externas são opcionais: falha de CDN nunca rejeita o import do aplicativo.
const baseFonts=document.createElement('link');
baseFonts.rel='stylesheet';baseFonts.href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap";baseFonts.referrerPolicy='no-referrer';
document.head.appendChild(baseFonts);
if(path.startsWith('/t/')){
 const publicTagId=decodeURIComponent(path.slice(3).split('/')[0]);
 const initialInfo=api<PublicInfo>(`/public/tags/${encodeURIComponent(publicTagId)}`);
 // O componente trata o erro original, inclusive quando a API falha antes do JS chegar.
 void initialInfo.catch(()=>{});
 void import('./cliente/ClientEntry').then(({mountClient})=>mountClient(publicTagId,initialInfo)).catch(showBootError);
}else{
 void import('./main').catch(showBootError);
}
function showBootError(){
 const root=document.getElementById('root');
 if(!root||root.childElementCount)return;
 const message=document.createElement('p');
 message.setAttribute('role','alert');message.textContent='Não foi possível carregar a página. Confira sua conexão.';
 const retry=document.createElement('button');retry.type='button';retry.textContent='Tentar novamente';
 retry.addEventListener('click',()=>window.location.reload());root.append(message,retry);
}
