import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=(path:string)=>readFileSync(new URL(path,import.meta.url),'utf8');
const client=read('../../../apps/web/src/cliente/Cliente.tsx');
const admin=read('../../../apps/web/src/admin/Admin.tsx');
const css=read('../../../apps/web/src/cliente/clienteBlueGray.css');

test('Capa inteira no NFC (06/12/2026): com capa, foto na tela toda, sem degradê, textos legíveis',()=>{
 assert.match(client,/data-cover=\{restaurant\?\.coverUrl\?'full':undefined\}/);
 assert.match(admin,/data-cover=\{editCover\?'full':undefined\}/);
 const sel='.client-app[data-cover="full"][data-ui="blue-gray"]';
 assert.ok(css.includes(`${sel} .client-experience-backdrop{position:fixed;inset:0;height:auto}`));
 const overlay=css.slice(css.indexOf(`${sel} .client-experience-overlay{`));
 assert.match(overlay.slice(0,overlay.indexOf('}')),/background:rgba\(/);
 assert.doesNotMatch(overlay.slice(0,overlay.indexOf('}')),/linear-gradient/);
 for(const part of ['.client-experience-intro{','.client-experience-footer{','.client-experience-caption{'])
  assert.ok(css.includes(`${sel} ${part}`),part);
 // Sem capa, a faixa suave da cor principal continua como antes.
 assert.ok(css.includes('.client-app[data-ui="blue-gray"] .client-experience-backdrop{\n inset:0 0 auto 0;height:clamp(150px,30vh,220px)'));
});
