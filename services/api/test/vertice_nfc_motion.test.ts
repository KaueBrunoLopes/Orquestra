import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {closeSheetSmoothly,SHEET_EXIT_MS} from '../../../apps/web/src/cliente/sheetMotion.ts';
const read=(f:string)=>readFileSync(new URL('../../../apps/web/src/'+f,import.meta.url),'utf8');

// UX21: abertura e fechamento imediatos, mesmo quando o aparelho permite animações.
test('NFC: menus internos sem atraso, cascata ou blur animado; splash independente',()=>{
 const css=read('cliente/clientMotion.css'),client=read('cliente/Cliente.tsx'),helper=read('cliente/sheetMotion.ts');
 assert.match(client,/import '\.\/clientMotion\.css';/);
 for(const name of ['Club','GuestInfo','QuickRequests','QuickOptions','SubOptions','NativeMenu'])
  assert.match(client,new RegExp(`close${name}=useCallback\\(\\(\\)=>closeSheetSmoothly\\(`),name);
 assert.equal(SHEET_EXIT_MS,0);
 let calls=0;closeSheetSmoothly(()=>calls++);assert.equal(calls,1);
 assert.doesNotMatch(helper,/setTimeout|requestAnimationFrame|\.classList/);
 for(const part of ['.client-guest-overlay','.vertice-public-overlay','.client-identity-overlay','.client-guest-sheet','.vertice-public-dialog','.client-quick-items','animation:none!important','transition:none!important','backdrop-filter:none!important'])
  assert.ok(css.includes(part),part);
 assert.doesNotMatch(css,/@keyframes|animation-delay|animation-duration/);
 assert.match(read('cliente/clientStartup.css'),/client-startup-reveal/);
});
