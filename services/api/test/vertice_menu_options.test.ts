import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const file=decodeURIComponent(new URL('../src/domain/verticeMenuOptions.ts',import.meta.url).pathname).replace(/^\/([A-Za-z]:)/,'$1');
const out=await build({entryPoints:[file],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
const {normalizeMenuOptionGroups,normalizeMenuSelections,priceMenuSelection}=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64')) as typeof import('../src/domain/verticeMenuOptions.ts');
const gid='group_size_000001',aid='group_extra_00001',small='option_small_0001',large='option_large_0001',cheese='option_cheese_001',bacon='option_bacon_0001';
const config=()=>[{id:gid,name:'Tamanho',min:1,max:1,options:[{id:small,name:'Pequeno',extraCents:0,available:true},{id:large,name:'Grande',extraCents:500,available:true}]},{id:aid,name:'Adicionais',min:0,max:2,options:[{id:cheese,name:'Queijo',extraCents:200,available:true},{id:bacon,name:'Bacon',extraCents:400,available:false}]}];
const chosen=[{groupId:gid,optionIds:[large]},{groupId:aid,optionIds:[cheese]}];
test('P4A: cálculo em centavos por unidade e snapshot independente',()=>{
 const c=config(),r=priceMenuSelection(1500,3,c,chosen);
 assert.equal(r.ok,true);if(!r.ok)return;
 assert.equal(r.unitPriceCents,2200);assert.equal(r.totalCents,6600);assert.equal(r.extraCents,700);
 c[0].options[1].name='Outro';c[0].options[1].extraCents=900;
 assert.equal(r.selections[0].optionName,'Grande');assert.equal(r.selections[0].extraCents,500);
 assert.ok(Object.isFrozen(r)&&Object.isFrozen(r.selections)&&Object.isFrozen(r.selections[0]));
});
test('P4A: produto legado sem grupos e grupo opcional',()=>{
 const legacy=priceMenuSelection(1299,2,[],[]);assert.ok(legacy.ok&&legacy.totalCents===2598);
 const optional=priceMenuSelection(1500,1,config(),[{groupId:gid,optionIds:[small]}]);assert.ok(optional.ok&&optional.totalCents===1500);
});
test('P4A: limites, indisponibilidade e vinculo ao grupo',()=>{
 assert.deepEqual(priceMenuSelection(1500,1,config(),[]),{ok:false,error:'SELECTION_LIMIT'});
 assert.deepEqual(priceMenuSelection(1500,1,config(),[{groupId:gid,optionIds:[small,large]}]),{ok:false,error:'SELECTION_LIMIT'});
 assert.deepEqual(priceMenuSelection(1500,1,config(),[chosen[0],{groupId:aid,optionIds:[bacon]}]),{ok:false,error:'OPTION_UNAVAILABLE'});
 assert.deepEqual(priceMenuSelection(1500,1,config(),[{groupId:gid,optionIds:[cheese]}]),{ok:false,error:'INVALID_SELECTION'});
 assert.deepEqual(priceMenuSelection(1500,1,config(),[...chosen,{groupId:'unknown_group_001',optionIds:[small]}]),{ok:false,error:'INVALID_SELECTION'});
});
test('P4A: rejeita preço do cliente, duplicatas, frações e estouro',()=>{
 for(const raw of [[{...chosen[0],extraCents:0}],[{groupId:gid,optionIds:[small,small]}],[chosen[0],chosen[0]],null])assert.equal(normalizeMenuSelections(raw),null);
 for(const q of [0,100,1.5])assert.deepEqual(priceMenuSelection(1500,q,config(),chosen),{ok:false,error:'INVALID_SELECTION'});
 assert.deepEqual(priceMenuSelection(100000000,1,config(),chosen),{ok:false,error:'PRICE_LIMIT'});
 const c=config();c[0].options[0].extraCents=-1;assert.equal(normalizeMenuOptionGroups(c),null);
 const d=config();d[0].min=2;assert.equal(normalizeMenuOptionGroups(d),null);
});
test('P4A: canonicaliza ordem de seleção sem alterar a entrada',()=>{
 const reversed=[...chosen].reverse();
 assert.deepEqual(normalizeMenuSelections(chosen),normalizeMenuSelections(reversed));
 assert.equal(reversed[0].groupId,aid);
});
