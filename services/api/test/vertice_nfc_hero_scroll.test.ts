import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {heroMask,showSwipeHint} from '../../../apps/web/src/cliente/heroScroll.ts';

const read=(path:string)=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');

test('Destaque fica no lugar: só a faixa sob o logo pequeno some, o resto continua visível',()=>{
 assert.equal(heroMask(300,0),null,'sem logo pequeno, sem máscara');
 assert.equal(heroMask(300,100),null,'bloco ainda abaixo do logo');
 assert.deepEqual(heroMask(60,100),{from:28,to:68},'começou a passar por baixo');
 assert.deepEqual(heroMask(-200,100),{from:288,to:328},'parte de cima sumiu, parte de baixo visível');
});

test('aviso de deslizar só aparece no topo e com os botões abaixo da dobra',()=>{
 assert.equal(showSwipeHint(0,900,800),true);
 assert.equal(showSwipeHint(0,700,800),false);
 assert.equal(showSwipeHint(40,900,800),false);
});

test('página do cliente envolve Destaque e campanhas e respeita reduzir movimento',()=>{
 const page=read('apps/web/src/cliente/Cliente.tsx');
 assert.match(page,/className="client-hero" ref=\{setHeroNode\}/);
 assert.match(page,/Deslize para ver as opções/);
 assert.match(page,/useHeroScroll\(heroNode,brandFloating,setSwipeHint\)/);
 const css=read('apps/web/src/cliente/clientHighlight.css');
 assert.match(css,/\.client-hero\.is-masked\{[^}]*mask-image:linear-gradient\(to bottom,transparent var\(--hero-fade-from/);
 assert.doesNotMatch(css,/client-hero[^{]*\{[^}]*(max-height:0|visibility:hidden|display:none|position:sticky)/,'o Destaque nunca é escondido nem preso');
 assert.match(css,/prefers-reduced-motion:reduce\)\{[^]*client-swipe-hint svg\{animation:none\}/);
 const fade=read('apps/web/src/cliente/fadeUnderBrand.ts');
 assert.match(fade,/:not\(\.client-hero\):not\(\.client-swipe-hint\)/);
});
