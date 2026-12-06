import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(f:string)=>readFileSync(new URL('../../../apps/web/src/'+f,import.meta.url),'utf8');

// Pedido do proprietário (06/12/2026): abrir e fechar os menus do NFC com animação visível e fluida.
test('NFC: painéis abrem e fecham com animação, sem animação para quem a desliga',()=>{
 const css=read('cliente/clientMotion.css'),client=read('cliente/Cliente.tsx'),helper=read('cliente/sheetMotion.ts');
 assert.match(client,/import '\.\/clientMotion\.css';/);
 for(const name of ['Club','GuestInfo','QuickRequests','QuickOptions','NativeMenu'])
  assert.match(client,new RegExp(`close${name}=useCallback\\(\\(\\)=>closeSheetSmoothly\\(`),name);
 assert.match(helper,/prefers-reduced-motion: reduce/);
 assert.match(helper,/classList\.add\('is-closing'\)/);
 for(const part of ['@keyframes client-sheet-in','@keyframes client-sheet-out','@keyframes client-sheet-up','@keyframes client-sheet-down','@keyframes client-overlay-in','.is-closing'])
  assert.ok(css.includes(part),part);
 const reduced=css.slice(css.indexOf('@media(prefers-reduced-motion:reduce)'));
 assert.ok(reduced.includes('animation:none'));
 assert.doesNotMatch(css,/(^|[^-])(width|height|top|left|margin)\s*:/m,'só transform/opacity nas animações');
});
