import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {HERO_HIDE_AFTER,heroHidden,showSwipeHint} from '../../../apps/web/src/cliente/heroScroll.ts';

const read=(path:string)=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');

test('Destaque sai ao rolar para baixo e só volta ao chegar no topo rolando para cima',()=>{
 assert.equal(heroHidden(HERO_HIDE_AFTER,0,false),false,'ainda dentro da folga');
 assert.equal(heroHidden(HERO_HIDE_AFTER+1,0,false),true,'começou a descer: sai');
 assert.equal(heroHidden(40,60,false),false,'subindo não esconde');
 assert.equal(heroHidden(300,400,true),true,'subindo no meio da página continua escondido');
 assert.equal(heroHidden(0,30,true),false,'chegou ao topo: volta');
 assert.equal(heroHidden(0,0,true),true,'parado no topo não alterna sozinho');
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
 assert.match(css,/\.client-hero\.is-gone\{max-height:0/,'a altura fecha: sem espaço vazio');
 assert.match(css,/\.client-hero\.is-gone>\*\{transform:translateX\(-112%\)/,'sai para o lado');
 assert.match(css,/overflow-anchor:none/);
 assert.match(css,/prefers-reduced-motion:reduce\)\{[^]*\.client-hero>\*\{transition:none\}/);
 const fade=read('apps/web/src/cliente/fadeUnderBrand.ts');
 assert.match(fade,/:not\(\.client-hero\):not\(\.client-swipe-hint\)/);
});
