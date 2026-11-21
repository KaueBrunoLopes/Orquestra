import test from 'node:test';
import assert from 'node:assert/strict';
import {
 HOMOLOG_DATABASE,HOMOLOG_CONFIG,HOMOLOG_ID,validateHomologConfig,
 parseInfo,hasBookmark,runD1Readonly,safeD1Report
} from './homolog_d1_readonly42d.mjs';
const goodConfig=[
 'name = "orquestra-homolog"','[[d1_databases]]','database_name = "'+HOMOLOG_DATABASE+'"',
 'database_id = "'+HOMOLOG_ID+'"','ENVIRONMENT = "homologation"'
].join('\n');
const info=JSON.stringify({name:HOMOLOG_DATABASE,uuid:HOMOLOG_ID,version:'production'});
const mark=JSON.stringify({bookmark:'00000085-ffffffff-00004c6d-2510c8b03a2eb2c48b2422bb3b33fad5'});
test('R03: alvo D1 homologação é imutável e bloqueia produção, IDs e múltiplos bancos',()=>{
 assert.equal(HOMOLOG_CONFIG,'services/api/wrangler.homolog.toml');
 validateHomologConfig(goodConfig);
 for(const config of [
  goodConfig.replace('orquestra-homolog','orquestra-prod'),
  goodConfig.replace(HOMOLOG_ID,'00000000-0000-0000-0000-000000000000'),
  goodConfig.replace('homologation','production'),
  goodConfig+'\n[[d1_databases]]'
 ])assert.throws(()=>validateHomologConfig(config),/BLOCKED/);
});
test('R03: JSON deve identificar banco e versão antes de consultar bookmark',()=>{
 assert.deepEqual(parseInfo(info),{version:'production',nameMatch:true,idMatch:true});
 assert.deepEqual(parseInfo('{broken'),{version:'unknown',nameMatch:false,idMatch:false});
 assert.equal(parseInfo(JSON.stringify({name:HOMOLOG_DATABASE,uuid:HOMOLOG_ID,version:'alpha'})).version,'alpha');
 assert.equal(hasBookmark(mark),true);
 assert.equal(hasBookmark('{}'),false);
 assert.equal(hasBookmark('invalid'),false);
});
test('R03: somente dois comandos whitelist sem escrita, export, restore ou SQL',()=>{
 const calls=[];
 const result=runD1Readonly({config:goodConfig,run:args=>{
  calls.push(args);
  return calls.length===1?info:mark;
 }});
 assert.equal(result.gate,'READONLY_VERIFIED');
 assert.equal(result.metadataOk,true);
 assert.equal(result.bookmarkOk,true);
 assert.equal(calls.length,2);
 assert.deepEqual(calls[0],['--no-install','wrangler','d1','info',HOMOLOG_DATABASE,'--config',HOMOLOG_CONFIG,'--json']);
 assert.deepEqual(calls[1],['--no-install','wrangler','d1','time-travel','info',HOMOLOG_DATABASE,'--config',HOMOLOG_CONFIG,'--json']);
 assert.doesNotMatch(JSON.stringify(calls),/restore|execute|export|migrations|--remote|--command/);
 assert.doesNotMatch(safeD1Report(result),/00000085|2510c8b0|eb3fafcf/);
});
test('R03: versão não reconhecida não bloqueia consulta read-only se bookmark existir',()=>{
 for(const version of ['beta','new-storage',undefined]){
  let calls=0;
  const meta={name:HOMOLOG_DATABASE,uuid:HOMOLOG_ID};
  if(version!==undefined)meta.version=version;
  const result=runD1Readonly({config:goodConfig,run:args=>{
   calls++;
   assert.equal(args.includes('restore'),false);
   assert.equal(args.includes('execute'),false);
   return calls===1?JSON.stringify(meta):mark;
  }});
  assert.equal(result.gate,'READONLY_VERIFIED');
  assert.equal(calls,2);
 }
 assert.equal(hasBookmark(JSON.stringify({current_bookmark:'00000085-aaaaa-bbbbb-ccccc'})),true);
 assert.equal(hasBookmark(JSON.stringify({currentBookmark:'00000085-aaaaa-bbbbb-ccccc'})),true);
});
test('R03: legado, banco diferente ou credencial insuficiente nunca gera PASS',()=>{
 const legacy=runD1Readonly({config:goodConfig,run:args=>{
  assert.ok(args.includes('info')&&!args.includes('restore'));
  return JSON.stringify({name:HOMOLOG_DATABASE,uuid:HOMOLOG_ID,version:'alpha'});
 }});
 assert.equal(legacy.gate,'NOT_VERIFIED');
 assert.equal(legacy.reason,'LEGACY_D1_ALPHA');
 const mismatch=runD1Readonly({config:goodConfig,run:args=>{
  assert.ok(!args.includes('time-travel'));
  return JSON.stringify({name:'prod',uuid:HOMOLOG_ID,version:'production'});
 }});
 assert.equal(mismatch.gate,'NOT_VERIFIED');
 assert.equal(mismatch.reason,'DATABASE_TARGET_UNCONFIRMED');
 const denied=runD1Readonly({config:goodConfig,run:()=>{throw Error('RAW TOKEN should never be logged')}});
 assert.equal(denied.gate,'NOT_VERIFIED');
 assert.equal(denied.reason,'METADATA_QUERY_FAILED');
 assert.doesNotMatch(safeD1Report(denied),/RAW TOKEN/);
 const missingBookmark=runD1Readonly({config:goodConfig,run:args=>
  args.includes('time-travel')?'{}':info
 });
 assert.equal(missingBookmark.gate,'NOT_VERIFIED');
 assert.equal(missingBookmark.reason,'BOOKMARK_UNAVAILABLE');
});
