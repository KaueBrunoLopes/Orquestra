import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const view=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');

test('avisos de sucesso são flutuantes, sem inserir bloco no fluxo do painel',()=>{
 assert.match(view,/actionNotice&&<div className="restaurant-toast-layer">/);
 assert.match(view,/className="restaurant-action-toast" role="status" aria-live="polite" aria-atomic="true"/);
 assert.match(view,/className="restaurant-action-toast-message">\{actionNotice\.message\}/);
 assert.doesNotMatch(view,/actionNotice&&<div className="notice success"/);
 assert.match(css,/\.restaurant-portal \.restaurant-toast-layer\{\s*position:fixed;z-index:100/);
 assert.match(css,/pointer-events:none/);
 assert.match(css,/\.restaurant-portal \.restaurant-action-toast\{[\s\S]*?pointer-events:auto/);
 assert.match(css,/@media\(max-width:550px\)/);
});

test('aviso desaparece em quatro segundos sem apagar notificações subsequentes',()=>{
 assert.match(view,/window\.setTimeout\(\(\)=>\{[\s\S]*?setActionNotice\(current=>current===actionNotice\?null:current\);[\s\S]*?\},4000\)/);
 assert.match(view,/return\(\)=>window\.clearTimeout\(timer\)/);
 assert.match(view,/function showActionNotice\(message:string\)\{setActionNotice\(\{message\}\);\}/);
 assert.match(css,/@keyframes restaurantToastFourSeconds/);
 assert.match(css,/animation:restaurantToastFourSeconds 4s linear both/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\s*\.restaurant-portal \.restaurant-action-toast\{animation:none\}/);
 assert.match(view,/aria-label="Fechar aviso" onClick=\{\(\)=>setActionNotice\(null\)\}/);
});

test('conta, garçom, liberação manual e em massa usam o mesmo aviso temporário',()=>{
 assert.match(view,/showActionNotice\(result\.tableReleased\?'Conta atendida\. Mesa liberada e demais pendências encerradas\.'\:item\?\.type==='BILL'\?'Solicitação de conta atendida\. A mesa permanece ocupada até o fechamento financeiro\.'\:'Chamado atendido\.'\)/);
 assert.match(view,/showActionNotice\(`Mesa \$\{table\.label\} liberada/);
 assert.match(view,/if\(!count\)\{showActionNotice\('Não há mesas ocupadas para liberar\.'\);return;\}/);
 assert.match(view,/showActionNotice\(result\.released>0\?/);
 assert.match(view,/clearPasswordFields\(\);setActionNotice\(null\);authGeneration\.current\+\+/);
 // Falhas operacionais devem continuar visíveis, sem desaparecer com o sucesso.
 assert.match(view,/error&&<div className="notice error" role="alert">/);
 assert.match(view,/if\(item\?\.type==='BILL'&&!await askConfirm\(/);
});
