import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fadeForTop,FADE_UNDER_BRAND_SELECTOR} from '../../../apps/web/src/cliente/fadeUnderBrand.ts';

const read=(path:string)=>readFileSync(new URL(path,import.meta.url),'utf8');
const client=read('../../../apps/web/src/cliente/Cliente.tsx');
const floating=read('../../../apps/web/src/cliente/FloatingBrand.tsx');
const css=read('../../../apps/web/src/cliente/floatingBrand.css');

test('Logo acompanha a rolagem (06/12/2026): encolhe no canto superior direito, transição suave, sem mover a capa',()=>{
 assert.match(client,/const brandFloating=useBrandOffscreen\(brandNode\);/);
 // Observa o cabeçalho inteiro, para o logo pequeno não sobrepor "Atendimento digital" (06/12/2026).
 assert.match(client,/<header className="client-experience-header" ref=\{setBrandNode\}>/);
 assert.doesNotMatch(client,/brandRef/);
 assert.match(client,/<FloatingBrand key=\{`flutuante-\$\{restaurant\?\.logoUrl\?\?'sem-logo'\}`\} name=\{restaurantName\} logoUrl=\{restaurant\?\.logoUrl\?\?null\} visible=\{brandFloating\}\/>/);
 assert.match(client,/data-brand-floating=\{brandFloating\?'true':'false'\}/);
 // Sem ouvir cada rolagem: IntersectionObserver, e só conta quando o logo passou pelo topo.
 assert.match(floating,/new IntersectionObserver/);
 assert.match(floating,/entry\.boundingClientRect\.top<0/);
 const observerHook=floating.slice(floating.indexOf('export function useBrandOffscreen'),floating.indexOf('export function useFadeUnderBrand'));
 assert.doesNotMatch(observerHook,/addEventListener\('scroll'/);
 // Escondido não recebe foco nem toque; visível volta ao início.
 assert.match(floating,/tabIndex=\{visible\?0:-1\}/);
 assert.match(floating,/aria-hidden=\{!visible\}/);
 assert.match(floating,/window\.scrollTo\(\{top:0,behavior:reduce\?'auto':'smooth'\}\)/);
 // Canto superior direito, fixo, sem nenhum fundo atrás do logo (o proprietário recusou a pílula de vidro, 06/12/2026), abaixo das janelas sobrepostas (z-index 120+).
 const base=css.slice(css.indexOf('.client-app .client-floating-brand{'),css.indexOf('}'));
 for(const part of ['position:fixed','z-index:60','top:max(12px,env(safe-area-inset-top))','right:max(14px,env(safe-area-inset-right))','background:none','border:0','box-shadow:none','pointer-events:none','transition:opacity .22s ease,transform .42s cubic-bezier(.2,.8,.2,1)'])
  assert.ok(base.includes(part),part);
 assert.ok(css.includes('.client-app .client-floating-brand[data-visible="true"]{opacity:1;pointer-events:auto;transform:none}'));
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{[\s\S]*transition:none/);
 // A capa não participa da animação.
 assert.doesNotMatch(css,/client-experience-backdrop/);
});

test('Conteúdo some aos poucos ao passar por baixo do logo pequeno, sem fundo atrás do logo (06/12/2026)',()=>{
 const band=56;
 assert.equal(fadeForTop(200,band),1);
 assert.equal(fadeForTop(band+28,band),1);
 assert.equal(fadeForTop(band+8,band),.5);
 assert.equal(fadeForTop(band-12,band),0);
 assert.equal(fadeForTop(-300,band),0);
 for(const part of ['.client-experience-intro > *','.client-experience-actions > *','.client-experience-footer'])assert.ok(FADE_UNDER_BRAND_SELECTOR.includes(part),part);
 assert.match(client,/useFadeUnderBrand\(brandFloating\);/);
 assert.match(floating,/window\.addEventListener\('scroll',schedule,\{passive:true\}\)/);
 assert.match(floating,/requestAnimationFrame\(update\)/);
 // Ao desligar, devolve a opacidade original.
 assert.match(floating,/for\(const node of nodes\(\)\)node\.style\.opacity='';/);
 assert.doesNotMatch(css,/glass/);
});
