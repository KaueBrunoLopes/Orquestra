import {api} from './shared/api';
import './cliente/clientStartup.css';
import type {PublicInfo} from './cliente/Cliente';
// A página pública nunca precisa carregar Admin, restaurante, equipe ou fila.
// O GET público (somente leitura) começa junto com os chunks do cliente.
const path=window.location.pathname;
// Fontes externas são opcionais: falha de CDN nunca rejeita o import do aplicativo.
const baseFonts=document.createElement('link');
baseFonts.rel='stylesheet';baseFonts.href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap";baseFonts.referrerPolicy='no-referrer';
baseFonts.id='client-base-fonts';baseFonts.dataset.fontStatus='pending';
baseFonts.addEventListener('load',()=>{baseFonts.dataset.fontStatus='loaded';},{once:true});baseFonts.addEventListener('error',()=>{baseFonts.dataset.fontStatus='error';},{once:true});
document.head.appendChild(baseFonts);
if(path.startsWith('/t/')){
 showInitialSplash();
 const publicTagId=decodeURIComponent(path.slice(3).split('/')[0]);
 const initialInfo=api<PublicInfo>(`/public/tags/${encodeURIComponent(publicTagId)}`);
 // O componente trata o erro original, inclusive quando a API falha antes do JS chegar.
 void initialInfo.catch(()=>{});
 void import('./cliente/ClientEntry').then(({mountClient})=>mountClient(publicTagId,initialInfo)).catch(showBootError);
}else{
 addHomeScreenManifest(path);
 void import('./main').catch(showBootError);
}
/** Ícone na tela inicial para /equipe e /restaurante (parecer de UX 10/12/2026, P1).
 * Só manifest: sem service worker nem cache offline (offline bloqueia operações).
 * O manifest não tem start_url de propósito: o atalho abre o endereço em que foi criado,
 * mantendo ?restaurante=…&area=… do aparelho autorizado. A página do cliente não recebe. */
function addHomeScreenManifest(current:string){
 const area=/^\/equipe(\/|$)/.test(current)?'equipe':/^\/restaurante(\/|$)/.test(current)?'restaurante':'';
 if(!area)return;
 const manifest=document.createElement('link');manifest.rel='manifest';manifest.href='/'+area+'.webmanifest';
 const touch=document.createElement('link');touch.rel='apple-touch-icon';touch.href='/apple-touch-icon.png';
 const capable=document.createElement('meta');capable.name='mobile-web-app-capable';capable.content='yes';
 const appleCapable=document.createElement('meta');appleCapable.name='apple-mobile-web-app-capable';appleCapable.content='yes';
 const title=document.createElement('meta');title.name='apple-mobile-web-app-title';title.content=area==='equipe'?'Equipe':'Restaurante';
 document.head.append(manifest,touch,capable,appleCapable,title);
}
function showInitialSplash(){
 const root=document.getElementById('root');if(!root)return;
 const screen=document.createElement('div');screen.className='client-startup-screen';screen.id='client-boot-splash';screen.dataset.ui='blue-gray';screen.dataset.uiTheme='light';screen.setAttribute('role','status');screen.setAttribute('aria-label','Preparando atendimento do restaurante');
 const inner=document.createElement('div');inner.className='client-startup-inner';
 const logo=document.createElement('div');logo.className='client-startup-logo';logo.setAttribute('aria-hidden','true');const mark=document.createElement('span');mark.className='client-startup-initial';mark.textContent='O';logo.append(mark);
 const name=document.createElement('p');name.className='client-startup-name';name.textContent='Orquestra Restaurante';
 const text=document.createElement('p');text.className='client-startup-copy';text.textContent='Preparando sua experiência…';
 const track=document.createElement('span');track.className='client-startup-track';track.setAttribute('aria-hidden','true');inner.append(logo,name,text,track);screen.append(inner);root.replaceChildren(screen);
 // Falha de import ou conexão muito lenta: nunca deixar uma espera sem saída.
 window.setTimeout(()=>{if(document.getElementById('client-boot-splash')===screen)showBootError();},12000);
}
function showBootError(){
 const root=document.getElementById('root');
 if(!root||root.childElementCount&&!document.getElementById('client-boot-splash'))return;
 root.replaceChildren();
 const message=document.createElement('p');
 message.setAttribute('role','alert');message.textContent='Não foi possível carregar a página. Confira sua conexão.';
 const retry=document.createElement('button');retry.type='button';retry.textContent='Tentar novamente';
 retry.addEventListener('click',()=>window.location.reload());root.append(message,retry);
}
