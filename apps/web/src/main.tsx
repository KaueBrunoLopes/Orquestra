import React, {useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {Cliente} from './cliente/Cliente';
import {VerticeStaffAccess} from './restaurante/VerticeStaff';
import {Restaurante} from './restaurante/Restaurante';
import {Admin} from './admin/Admin';
import {PrivacyNotice} from './privacy/PrivacyNotice';
import './style.css';

function App(){
 const path=window.location.pathname;
 useEffect(()=>{
  document.title=path.startsWith('/admin')?'Orquestra | Administração TOORU'
   :path==='/equipe'?'Vértice | Equipe'
   :path.startsWith('/restaurante')?'Orquestra | Portal do Restaurante'
   :path.startsWith('/t/')?'Orquestra | Atendimento'
   :path==='/privacidade'?'Orquestra | Privacidade'
   :'Orquestra | NFC para Restaurantes';
 },[path]);
 if(path.startsWith('/t/'))return <Cliente publicTagId={decodeURIComponent(path.slice(3).split('/')[0])}/>;
 if(path==='/equipe')return <VerticeStaffAccess/>;
 if(path.startsWith('/restaurante'))return <Restaurante/>;
 if(path.startsWith('/admin'))return <Admin/>;
 if(path==='/privacidade')return <PrivacyNotice/>;
 return <div className="landing"><header className="brand"><img src="/tooru-mark.svg" alt=""/> TOORU <span>RESTAURANTES</span></header><main className="hero"><span className="eyebrow">TOORU / SOLUÇÕES DIGITAIS</span><h1>Atender bem começa com um toque.</h1><p>Sistema de atendimento em mesas com NFC, pensado para simplificar a experiência de clientes e equipes.</p><div className="actions"><a className="btn" href="/restaurante">Painel do restaurante</a><a className="btn secondary" href="/admin">Administração TOORU</a></div><p className="hint">Clientes acessam aproximando o celular da tag NFC na mesa.</p><p className="landing-privacy"><a href="/privacidade" referrerPolicy="no-referrer">Privacidade</a></p></main></div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
