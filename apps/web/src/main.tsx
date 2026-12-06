import React, {useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {Cliente} from './cliente/Cliente';
import {VerticeStaffAccess} from './restaurante/VerticeStaff';
import {Restaurante} from './restaurante/Restaurante';
import {Admin} from './admin/Admin';
import {PrivacyNotice} from './privacy/PrivacyNotice';
import {Fila} from './fila/Fila';
import './style.css';
import './shared/blueGray.css';
import './shared/publicBlueGray.css';
import {useSystemColorScheme} from './shared/useSystemColorScheme';

function App(){
 const path=window.location.pathname;
 const scheme=useSystemColorScheme();
 useEffect(()=>{
  document.title=path.startsWith('/admin')?'Orquestra Restaurante | Administração TOORU'
   :path==='/equipe'?'Orquestra Restaurante | Equipe'
   :path.startsWith('/restaurante')?'Orquestra Restaurante | Painel do restaurante'
   :path.startsWith('/t/')?'Orquestra Restaurante | Atendimento'
   :path.startsWith('/fila/')?'Orquestra Restaurante | Fila de espera'
   :path==='/privacidade'?'Orquestra Restaurante | Privacidade'
   :'Orquestra Restaurante | Atendimento por NFC';
 },[path]);
 if(path.startsWith('/t/'))return <Cliente publicTagId={decodeURIComponent(path.slice(3).split('/')[0])}/>;
 if(path.startsWith('/fila/'))return <Fila publicId={decodeURIComponent(path.slice(6).split('/')[0])}/>;
 if(path==='/equipe')return <VerticeStaffAccess/>;
 if(path.startsWith('/restaurante'))return <Restaurante/>;
 if(path.startsWith('/admin'))return <Admin/>;
 if(path==='/privacidade')return <PrivacyNotice/>;
 return <div className="landing" data-ui="blue-gray" data-ui-theme={scheme}>
  <header className="landing-header"><span className="landing-brand"><img src="/tooru-mark.svg" alt=""/> Orquestra Restaurante</span><span className="landing-product">Atendimento digital para restaurantes · uma solução TOORU</span></header>
  <main className="landing-main">
   <p className="eyebrow">TOORU / SOLUÇÕES DIGITAIS</p>
   <h1>Atender bem começa com um toque.</h1>
   <p className="landing-lead">Sistema de atendimento em mesas com NFC, pensado para simplificar a experiência de clientes e equipes.</p>
   <nav className="landing-entries" aria-label="Escolha como entrar">
    <a className="landing-entry" href="/restaurante"><strong>Painel do restaurante</strong><span>Mesas, chamados, cardápio, equipe e configurações. Entre com o identificador e a senha do restaurante.</span></a>
    <a className="landing-entry" href="/equipe"><strong>Equipe</strong><span>Garçom, cozinha, caixa e gerência, cada um com o seu PIN em um aparelho autorizado.</span></a>
    <a className="landing-entry" href="/admin"><strong>Administração TOORU</strong><span>Uso interno da TOORU: cadastro de restaurantes, mesas, placas NFC e recursos contratados.</span></a>
   </nav>
   <p className="hint">Clientes acessam aproximando o celular da tag NFC na mesa.</p>
   <p className="landing-privacy"><a href="/privacidade" referrerPolicy="no-referrer">Privacidade</a></p>
  </main>
 </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
