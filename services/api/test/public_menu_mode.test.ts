import test from 'node:test';
import assert from 'node:assert/strict';
import {publicMenuSelection,publicNativeMenuAllowed,validPublicMenuMode} from '../src/publicMenuMode.ts';
const url='https://example.com/menu';
test('UX17: escolha explícita e compatibilidade com restaurantes antigos',()=>{
 for(const [mode,native,external] of [['AUTO',true,null],['EXTERNAL',false,url],['NATIVE',true,null],['BOTH',true,url],['OFF',false,null]] as const){
  assert.deepEqual(publicMenuSelection(mode,url,true),{native,external});
 }
 assert.deepEqual(publicMenuSelection('AUTO',url,false),{native:false,external:url});
 assert.deepEqual(publicMenuSelection('NATIVE',url,false),{native:false,external:null});
 assert.deepEqual(publicMenuSelection('BOTH',null,true),{native:true,external:null});
 assert.deepEqual(publicMenuSelection('BOTH',url,false),{native:false,external:url});
 assert.equal(publicNativeMenuAllowed('EXTERNAL'),false);assert.equal(publicNativeMenuAllowed('OFF'),false);
 assert.equal(publicNativeMenuAllowed('BOTH'),true);assert.equal(validPublicMenuMode('INVALID'),false);
});
