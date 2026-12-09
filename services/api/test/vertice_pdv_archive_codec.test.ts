import test from 'node:test';
import assert from 'node:assert/strict';
import {packArchive,unpackArchive} from '../src/domain/verticeArchiveCodec.ts';
test('PDV compactação local: gzip, canonical, checksums, tenant e limites; sem descarte',async()=>{
 const records=Array.from({length:100},(_,i)=>({id:'sale_'+i,amountCents:1299,items:[{name:'Hamburguer da casa',quantity:2,unitCents:650}],operator:'vst_test'}));
 const envelope={version:1 as const,restaurantId:'rst_a',period:'2026-12',records};
 const {gzip,manifest}=await packArchive(envelope);
 assert.ok(manifest.gzipBytes<manifest.plainBytes);
 assert.deepEqual(await unpackArchive(gzip,manifest,'rst_a'),envelope);
 await assert.rejects(unpackArchive(gzip,manifest,'rst_b'));
 const corrupted=gzip.slice();corrupted[10]^=1;
 await assert.rejects(unpackArchive(corrupted,manifest,'rst_a'));
 await assert.rejects(unpackArchive(gzip,{...manifest,records:99},'rst_a'));
 await assert.rejects(packArchive({...envelope,records:[{amountCents:1.2}]}));
 await assert.rejects(packArchive({...envelope,records:[{big:'x'.repeat(2*1024*1024)}]}));
 console.log('Arquivo sintético: '+manifest.plainBytes+' -> '+manifest.gzipBytes+' bytes (não mede produção)');
});
