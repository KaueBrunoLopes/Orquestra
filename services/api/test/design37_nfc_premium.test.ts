import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const client=readFileSync(new URL('../../../apps/web/src/cliente/Cliente.tsx',import.meta.url),'utf8');
const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');

test('3.7-A1: foto/cores/logo/mensagem reais, fallback e prévia ilustrativa no Admin',()=>{
 assert.match(client,/className="client-app client-experience" style=\{theme\}/);
 assert.match(client,/backgroundImage:\x60url\(\$\{JSON\.stringify\(restaurant\.coverUrl\)\}\)\x60/);
 assert.match(client,/restaurant\?\.primaryColor/);
 assert.match(client,/restaurant\?\.accentColor/);
 assert.match(client,/name=\{restaurantName\} logoUrl=\{restaurant\?\.logoUrl\?\?null\}/);
 assert.match(client,/logoUrl&&!failed/);
 assert.match(client,/onError=\{\(\)=>setFailed\(true\)\}/);
 assert.match(client,/restaurant\?\.welcomeMessage\|\|'Como podemos ajudar\?'/);
 assert.match(client,/MESA \{restaurant\?\.table\|\|'—'\}/);
 assert.match(admin,/className="client-app client-experience brand-preview"/);
 assert.match(admin,/editCover\?\{backgroundImage:/);
 assert.match(admin,/editLogo\?<img src=\{editLogo\}/);
 assert.match(admin,/className="service-tile client-action client-action-primary" disabled/);
 assert.match(admin,/className="service-tile client-action client-action-light" disabled/);
 assert.match(admin,/Prévia das alterações ainda não salvas; botões ilustrativos/);
});
test('3.7-A1: cardápio opcional, chamado garçom e conta com as mesmas operações',()=>{
 const menu=client.indexOf("restaurant?.menuUrl&&<a className=\"menu-link client-action");
 const waiter=client.indexOf("onClick={()=>request('WAITER')}",menu);
 const bill=client.indexOf("onClick={()=>request('BILL')}",waiter);
 assert.ok(menu>0&&waiter>menu&&bill>waiter,'ordem: cardápio, garçom, conta');
 assert.match(client,/post\(\x60\/public\/tags\/\$\{encodeURIComponent\(publicTagId\)\}\/menu-view\x60,\{\}\)/);
 assert.match(client,/target="_blank" rel="noopener noreferrer"/);
 assert.match(client,/async function request\(type:ServiceType\)/);
 assert.match(client,/if\(!ready\|\|!online\|\|busy\|\|!statusKnown\|\|tablePending\[type\]\)return/);
 assert.match(client,/Idempotency-Key':makeIdempotency\(\)/);
 assert.match(client,/tablePending\.WAITER\|\|hasPending\('WAITER'\)/);
 assert.match(client,/tablePending\.BILL\|\|hasPending\('BILL'\)/);
 assert.match(client,/serviceStatusMessage\(type,tablePending\[type\],hasPending\(type\),feedback\[type\]\)/);
 assert.match(client,/requests\.length>0&&!closed/);
 assert.match(client,/unavailable\?<div/);
 assert.match(client,/closed\?<div/);
});
test('3.7-A1: estilos mobile-first, sem corte e sem interferência no painel operacional',()=>{
 assert.match(css,/\.client-app\.client-experience\{/);
 assert.match(css,/min-height:100svh/);
 assert.match(css,/\.client-experience \.client-experience-backdrop/);
 assert.match(css,/background-size:cover/);
 assert.match(css,/\.client-experience \.client-experience-overlay/);
 assert.match(css,/\.client-experience \.client-action-primary/);
 assert.match(css,/\.client-experience \.client-action-light/);
 assert.match(css,/\.client-experience \.client-experience-status/);
 assert.match(css,/@media\(max-width:350px\)/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
 assert.match(css,/outline:3px solid #fff/);
 assert.match(css,/\.client-experience\.brand-preview \.client-experience-surface/);
 assert.doesNotMatch(css,/\.portal \.client-experience/);
 assert.doesNotMatch(css,/\.admin-portal \.client-experience-backdrop/);
});
