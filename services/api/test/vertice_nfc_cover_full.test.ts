import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=(path:string)=>readFileSync(new URL(path,import.meta.url),'utf8');
const client=read('../../../apps/web/src/cliente/Cliente.tsx');
const admin=read('../../../apps/web/src/admin/Admin.tsx');
const css=read('../../../apps/web/src/cliente/clienteBlueGray.css');
const rule=(selector:string)=>{const i=css.indexOf(selector+'{');assert.ok(i>=0,selector);return css.slice(i,css.indexOf('}',i));};
const sel='.client-app[data-cover="full"][data-ui="blue-gray"]';

test('Página do cliente (06/12/2026): cores do restaurante, sem caixas atrás de boas-vindas/logo, capa inteira e parada',()=>{
 assert.match(client,/data-cover=\{restaurant\?\.coverUrl\?'full':undefined\}/);
 assert.match(admin,/data-cover=\{editCover\?'full':undefined\}/);
 assert.match(client,/const colorScheme='light';/);
 assert.doesNotMatch(client,/useSystemColorScheme/);
 assert.doesNotMatch(css,/\[data-ui-theme="dark"\] \.client-experience-overlay/);
 // Fundo sempre pela cor principal do restaurante.
 assert.match(rule('.client-app.client-experience[data-ui="blue-gray"]:not(.client-loading):not(.client-load-error)'),/var\(--brand\)/);
 // Sem caixa atrás do logo nem das boas-vindas.
 assert.match(rule('.client-app[data-ui="blue-gray"] .client-experience-brand'),/background:none;border:0/);
 assert.match(rule('.client-app[data-ui="blue-gray"] .client-experience-intro'),/background:none;border:0;box-shadow:none;padding:0/);
 assert.ok(!css.includes(`${sel} .client-experience-intro{`));
 // Capa: tela toda, fixa, altura estável (não aumenta/diminui com a barra do navegador), sem animação nem degradê.
 const backdrop=rule(`${sel} .client-experience-backdrop`);
 for(const part of ['position:fixed','height:100lvh','z-index:0','transform:none','animation:none'])assert.ok(backdrop.includes(part),part);
 assert.match(rule(`${sel} .client-cover-image`),/object-fit:cover/);
 assert.match(client,/<ClientCover key=/);
 assert.match(admin,/<ClientCover key=/);
 const overlay=rule(`${sel} .client-experience-overlay`);
 assert.match(overlay,/background:rgba\(/);
 assert.doesNotMatch(overlay,/linear-gradient/);
});
