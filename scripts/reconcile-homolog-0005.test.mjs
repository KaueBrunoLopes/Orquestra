import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateSchema,STATUS_SQL} from './reconcile-homolog-0005.mjs';
const valid={
 m1:1,m2:1,m3:1,m4:1,m5:0,m6:0,
 tables_disabled_at:1,tags_retired_at:1,tags_replaced_by:1,tags_access_epoch:1,
 sessions_nfc_tag_id:1,sessions_tag_epoch:1,sessions_tag_fk:1,
 sessions_tag_index:1,index_col0:1,index_col1:1,index_col2:1,index_count:3,
 table_label_snapshot:1,missing_snapshots:0,subtitle_column:0
};
test('schema da 0005 completo permite registrar apenas histórico faltante',()=>{
 assert.equal(evaluateSchema(valid),'reconcile');
 assert.equal(evaluateSchema({...valid,m5:1}),'already-recorded');
 assert.equal(evaluateSchema({...valid,m5:1,m6:1,subtitle_column:1}),'already-recorded');
});
test('schema parcial, histórico inconsistente e índices divergentes bloqueiam deploy',()=>{
 for(const key of Object.keys(valid)){
  if(key==='m5')continue;
  const wrong={...valid,[key]:valid[key]===0?1:0};
  assert.throws(()=>evaluateSchema(wrong),/Divergências na 0005/,key);
 }
 assert.throws(()=>evaluateSchema(null),/Diagnóstico D1 ausente/);
 assert.throws(()=>evaluateSchema({...valid,m5:2}),/Divergências na 0005/);
});
test('pré-diagnóstico não consulta dados de clientes nem modifica esquema',()=>{
 assert.match(STATUS_SQL,/pragma_table_info/);
 assert.match(STATUS_SQL,/pragma_foreign_key_list/);
 assert.match(STATUS_SQL,/pragma_index_info/);
 assert.doesNotMatch(STATUS_SQL,/SELECT\s+\*|token_digest|public_tag_id|password_hash|actor_ref|ALTER TABLE|INSERT INTO/i);
});