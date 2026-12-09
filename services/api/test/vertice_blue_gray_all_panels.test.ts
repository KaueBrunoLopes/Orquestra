import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=(p:string)=>readFileSync(new URL('../../../apps/web/src/'+p,import.meta.url),'utf8');
const admin=read('admin/Admin.tsx'),restaurant=read('restaurante/Restaurante.tsx'),client=read('cliente/Cliente.tsx');
const main=read('main.tsx'),privacy=read('privacy/PrivacyNotice.tsx');
const tokens=read('shared/blueGray.css'),adminCss=read('admin/adminBlueGray.css'),clientCss=read('cliente/clienteBlueGray.css'),publicCss=read('shared/publicBlueGray.css');
const html=readFileSync(new URL('../../../apps/web/index.html',import.meta.url),'utf8');

test('Blue Gray em todos os painéis: Admin, logins, NFC, página inicial e privacidade',()=>{
 assert.match(admin,/<div className="auth-screen" data-ui="blue-gray" data-ui-theme=\{adminColorMode\}>/);
 assert.match(admin,/className="portal admin-portal" data-admin-theme=\{adminColorMode\} data-ui="blue-gray" data-ui-theme=\{adminColorMode\}/);
 assert.match(admin,/brand-preview" style=\{previewTheme\} \{...previewThemed.attrs\} data-ui="blue-gray"/);
 assert.match(restaurant,/<div className="auth-screen" data-ui="blue-gray" data-ui-theme=\{restaurantColorMode\}>/);
 assert.match(restaurant,/<a href="\/equipe">Sou funcionário: entrar com meu PIN<\/a>/);
 assert.equal((client.match(/data-ui="blue-gray" data-ui-theme=\{colorScheme\}/g)||[]).length,2,'erro e experiência NFC');
 const startup=read('cliente/ClientStartupGate.tsx');
 assert.match(startup,/className="client-startup-screen" data-ui="blue-gray" data-ui-theme="light"/,'splash personalizado mantém tema claro');
 const bootstrap=read('bootstrap.ts');
 assert.match(bootstrap,/screen.dataset.ui='blue-gray';screen.dataset.uiTheme='light'/,'splash inicial também mantém tema claro');
 // 06/12/2026: a página do cliente não segue o modo claro/escuro do celular; usa sempre as cores do restaurante.
 assert.doesNotMatch(client,/useSystemColorScheme/);
 assert.match(main,/className="landing" data-ui="blue-gray"/);
 assert.match(main,/href="\/equipe"/);
 assert.match(privacy,/className="privacy-shell" data-ui="blue-gray"/);
 assert.match(html,/theme-color" content="#f7f8fa"/);
});
test('Blue Gray: mesmos tokens aprovados, claro e escuro, sem alterar o tema do /restaurante e do /equipe',()=>{
 for(const t of ['--ds-background:#f7f8fa','--ds-surface:#fff','--ds-border:#dadee6','--ds-title:#1f2633','--brand:#8b0f14'])assert.ok(tokens.includes(t),t);
 assert.match(tokens,/\[data-ui="blue-gray"\]\[data-ui-theme="dark"\]\{[\s\S]*--ds-background:#131a25/);
 assert.match(adminCss,/\.admin-portal\[data-ui="blue-gray"\]\[data-admin-theme="dark"\] \.btn:not\(\.secondary\)/);
 assert.match(clientCss,/--brand:var\(--restaurant-primary/,'a cor do restaurante continua sendo a cor de ação no NFC');
 assert.match(publicCss,/\.landing\[data-ui="blue-gray"\]/);
 assert.ok(!read('restaurante/restaurantBlueGray.css').includes('data-ui='));
 assert.ok(!read('restaurante/staffBlueGray.css').includes('data-ui='));
});
test('Blue Gray: tema do NFC segue o aparelho sem gravar nada no navegador',()=>{
 const hook=read('shared/useSystemColorScheme.ts');
 assert.match(hook,/prefers-color-scheme: dark/);
 assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(hook));
 assert.match(client,/const colorScheme='light';/);
});
