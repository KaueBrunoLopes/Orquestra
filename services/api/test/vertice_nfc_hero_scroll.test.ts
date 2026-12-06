import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {heroProgress,heroStickyTop,showSwipeHint} from '../../../apps/web/src/cliente/heroScroll.ts';

const read=(path:string)=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');

test('progresso do Destaque vai de 0 a 1 conforme os botões o cobrem',()=>{
 assert.equal(heroProgress(300,200,400),0);
 assert.equal(heroProgress(300,200,300),0);
 assert.equal(heroProgress(300,200,200),0.5);
 assert.equal(heroProgress(300,200,100),1);
 assert.equal(heroProgress(300,200,-50),1);
 assert.equal(heroProgress(300,0,100),0);
});

test('Destaque fica parado no lugar ou sobe para caber inteiro na tela',()=>{
 assert.equal(heroStickyTop(120,300,800),120);
 assert.equal(heroStickyTop(400,500,800),284);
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
 assert.match(page,/useHeroScroll\(heroNode,setSwipeHint\)/);
 const css=read('apps/web/src/cliente/clientHighlight.css');
 assert.match(css,/\.client-hero\.is-sticky\{[^}]*position:sticky/);
 assert.match(css,/prefers-reduced-motion:reduce\)\{[^]*client-hero/);
 const fade=read('apps/web/src/cliente/fadeUnderBrand.ts');
 assert.match(fade,/:not\(\.client-hero\):not\(\.client-swipe-hint\)/);
});
