import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(f:string)=>readFileSync(new URL('../../../apps/web/src/'+f,import.meta.url),'utf8');
const reducedBeats3d=(css:string)=>css.slice(css.indexOf('@media(prefers-reduced-motion:reduce)')).includes(':is(.client-action,.client-bottom-row .client-guest-launch):is(:hover,:active):not(:disabled){transform:none');

// Pedido do proprietário (06/12/2026): botões do NFC em vidro, com morphing, sem mudar atendimento.
test('NFC: botões em vidro fosco com morphing e respeito a quem desliga animações',()=>{
 const css=read('cliente/clientGlass.css');
 assert.match(read('cliente/Cliente.tsx'),/import '\.\/clientGlass\.css';/);
 assert.match(read('admin/Admin.tsx'),/import '\.\.\/cliente\/clientGlass\.css';/,'prévia do Admin igual ao NFC');
 for(const part of ['backdrop-filter:var(--glass-blur)','-webkit-backdrop-filter:var(--glass-blur)','@keyframes client-glass-morph','@keyframes client-glass-sheen','@supports not ((backdrop-filter:blur(1px))'])
  assert.ok(css.includes(part),part);
 // Revisão (06/12/2026, "ainda se mantém um cinza"): o vidro é tingido pelas cores do restaurante, sem base cinza.
 assert.ok(css.includes('--glass-tint:var(--restaurant-accent')&&css.includes('color-mix(in srgb,var(--glass-tint) 46%,transparent)'));
 assert.ok(css.includes('--glass-primary-tint:var(--brand)'));
 // Revisão 3 (06/12/2026, "menos transparência, mais 3D, mais elegante"): face quase sólida na cor do restaurante,
 // chanfro, sombras em camadas e botão que afunda ao tocar.
 const solid=css.slice(css.indexOf('/* Revisão 3'));
 assert.ok(solid.includes('--face:var(--glass-tint)')&&solid.includes('--face:var(--glass-primary-tint)'));
 assert.ok(solid.includes('color-mix(in srgb,var(--face) 88%,#fff)')&&solid.includes('color-mix(in srgb,var(--face) 92%,#000)'));
 assert.ok(solid.includes('box-shadow:var(--solid-bevel),var(--solid-lift)')&&solid.includes('box-shadow:var(--solid-press)'));
 assert.ok(solid.includes('.client-bottom-row .client-guest-launch')&&solid.includes('.client-highlight{'),'mesmo relevo no Destaque e nos botões do fim');
 assert.ok(reducedBeats3d(css),'quem desliga animações não vê o botão subir ou afundar');
 assert.doesNotMatch(css,/rgba\(12,16,28/,'sem véu cinza');
 const reduced=css.slice(css.indexOf('@media(prefers-reduced-motion:reduce)'));
 assert.ok(reduced.includes('animation:none')&&reduced.includes('transition:none')&&reduced.includes('transform:none'));
 assert.doesNotMatch(css,/client-experience-backdrop/,'capa continua parada');
});
test('NFC: fim da página com Wi-Fi e Informações lado a lado, sem duplicar o Wi-Fi',()=>{
 const client=read('cliente/Cliente.tsx'),css=read('cliente/clientGlass.css'),wifi=read('cliente/WifiSheet.tsx');
 assert.match(client,/className=\{'client-bottom-row'/);
 assert.match(client,/className="client-guest-launch client-wifi-launch" onClick=\{\(\)=>setWifiOpen\(true\)\}/);
 assert.match(client,/<GuestInfoSheet info=\{restaurant.guestInfo\} onClose=\{closeGuestInfo\} hideWifi\/>/);
 assert.match(css,/\.client-bottom-row\{display:grid;grid-template-columns:1fr 1fr/);
 assert.match(wifi,/navigator\.clipboard\.writeText/);
 assert.match(wifi,/o navegador não pode conectar o Wi-Fi sozinho/);
});
