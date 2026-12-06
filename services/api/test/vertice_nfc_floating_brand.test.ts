import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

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
 assert.doesNotMatch(floating,/addEventListener\('scroll'/);
 // Escondido não recebe foco nem toque; visível volta ao início.
 assert.match(floating,/tabIndex=\{visible\?0:-1\}/);
 assert.match(floating,/aria-hidden=\{!visible\}/);
 assert.match(floating,/window\.scrollTo\(\{top:0,behavior:reduce\?'auto':'smooth'\}\)/);
 // Canto superior direito, fixo, pílula de vidro na cor principal (não se mistura com os botões ao rolar, 06/12/2026), abaixo das janelas sobrepostas (z-index 120+).
 const base=css.slice(css.indexOf('.client-app .client-floating-brand{'),css.indexOf('}'));
 for(const part of ['position:fixed','z-index:60','top:max(12px,env(safe-area-inset-top))','right:max(14px,env(safe-area-inset-right))','border-radius:999px','backdrop-filter:var(--glass-blur','color-mix(in srgb,var(--glass-primary-tint','pointer-events:none','transition:opacity .22s ease,transform .42s cubic-bezier(.2,.8,.2,1)'])
  assert.ok(base.includes(part),part);
 assert.ok(css.includes('.client-app .client-floating-brand[data-visible="true"]{opacity:1;pointer-events:auto;transform:none}'));
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{[\s\S]*transition:none/);
 // A capa não participa da animação.
 assert.doesNotMatch(css,/client-experience-backdrop/);
});
