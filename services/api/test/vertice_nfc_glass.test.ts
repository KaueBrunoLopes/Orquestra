import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(f:string)=>readFileSync(new URL('../../../apps/web/src/'+f,import.meta.url),'utf8');

// Pedido do proprietário (06/12/2026): botões do NFC em vidro, com morphing, sem mudar atendimento.
test('NFC: botões em vidro fosco com morphing e respeito a quem desliga animações',()=>{
 const css=read('cliente/clientGlass.css');
 assert.match(read('cliente/Cliente.tsx'),/import '\.\/clientGlass\.css';/);
 assert.match(read('admin/Admin.tsx'),/import '\.\.\/cliente\/clientGlass\.css';/,'prévia do Admin igual ao NFC');
 for(const part of ['backdrop-filter:var(--glass-blur)','-webkit-backdrop-filter:var(--glass-blur)','@keyframes client-glass-morph','@keyframes client-glass-sheen','@supports not ((backdrop-filter:blur(1px))'])
  assert.ok(css.includes(part),part);
 const reduced=css.slice(css.indexOf('@media(prefers-reduced-motion:reduce)'));
 assert.ok(reduced.includes('animation:none')&&reduced.includes('transition:none')&&reduced.includes('transform:none'));
 assert.doesNotMatch(css,/client-experience-backdrop/,'capa continua parada');
});
