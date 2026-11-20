/** ORQUESTRA — corrige APENAS histórico 0005 no D1 de HOMOLOGAÇÃO.
 * Não mexe em schema/linhas operacionais. Falha fechado se estrutura divergir.
 */
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const config='services/api/wrangler.homolog.toml';
const database='orquestra-homolog-db';
const uuid='eb3fafcf-c853-40a1-8acb-38b5e9210284';
const migration='0005_table_tag_management.sql';
export const STATUS_SQL=String.raw`SELECT
 (SELECT count(*) FROM d1_migrations WHERE name='0001_initial.sql') AS m1,
 (SELECT count(*) FROM d1_migrations WHERE name='0002_security.sql') AS m2,
 (SELECT count(*) FROM d1_migrations WHERE name='0003_mfa_recovery.sql') AS m3,
 (SELECT count(*) FROM d1_migrations WHERE name='0004_branding.sql') AS m4,
 (SELECT count(*) FROM d1_migrations WHERE name='0005_table_tag_management.sql') AS m5,
 (SELECT count(*) FROM d1_migrations WHERE name='0006_nfc_welcome_subtitle.sql') AS m6,
 (SELECT count(*) FROM pragma_table_info('tables') WHERE name='disabled_at' AND upper(type)='TEXT') AS tables_disabled_at,
 (SELECT count(*) FROM pragma_table_info('nfc_tags') WHERE name='retired_at' AND upper(type)='TEXT') AS tags_retired_at,
 (SELECT count(*) FROM pragma_table_info('nfc_tags') WHERE name='replaced_by_tag_id' AND upper(type)='TEXT') AS tags_replaced_by,
 (SELECT count(*) FROM pragma_table_info('nfc_tags') WHERE name='access_epoch' AND upper(type)='INTEGER' AND "notnull"=1 AND trim(dflt_value)='1') AS tags_access_epoch,
 (SELECT count(*) FROM pragma_table_info('client_sessions') WHERE name='nfc_tag_id' AND upper(type)='TEXT') AS sessions_nfc_tag_id,
 (SELECT count(*) FROM pragma_table_info('client_sessions') WHERE name='tag_access_epoch' AND upper(type)='INTEGER') AS sessions_tag_epoch,
 (SELECT count(*) FROM pragma_foreign_key_list('client_sessions') WHERE "from"='nfc_tag_id' AND "table"='nfc_tags' AND "to"='id') AS sessions_tag_fk,
 (SELECT count(*) FROM pragma_index_list('client_sessions') WHERE name='idx_client_sessions_tag_epoch') AS sessions_tag_index,
 (SELECT count(*) FROM pragma_index_info('idx_client_sessions_tag_epoch') WHERE seqno=0 AND name='nfc_tag_id') AS index_col0,
 (SELECT count(*) FROM pragma_index_info('idx_client_sessions_tag_epoch') WHERE seqno=1 AND name='tag_access_epoch') AS index_col1,
 (SELECT count(*) FROM pragma_index_info('idx_client_sessions_tag_epoch') WHERE seqno=2 AND name='revoked_at') AS index_col2,
 (SELECT count(*) FROM pragma_index_info('idx_client_sessions_tag_epoch')) AS index_count,
 (SELECT count(*) FROM pragma_table_info('table_sessions') WHERE name='table_label_snapshot' AND upper(type)='TEXT') AS table_label_snapshot,
 (SELECT count(*) FROM table_sessions WHERE table_label_snapshot IS NULL) AS missing_snapshots,
 (SELECT count(*) FROM pragma_table_info('restaurants') WHERE name='welcome_subtitle' AND upper(type)='TEXT') AS subtitle_column`;

const MUST_EXIST=['m1','m2','m3','m4','tables_disabled_at','tags_retired_at',
 'tags_replaced_by','tags_access_epoch','sessions_nfc_tag_id','sessions_tag_epoch',
 'sessions_tag_fk','sessions_tag_index','index_col0','index_col1','index_col2',
 'table_label_snapshot'];
export function evaluateSchema(row){
 if(!row||typeof row!=='object')throw Error('Diagnóstico D1 ausente; histórico não alterado.');
 const issues=MUST_EXIST.filter(key=>row[key]!==1);
 if(row.index_count!==3)issues.push('index_count');
 if(row.missing_snapshots!==0)issues.push('missing_snapshots');
 if(![0,1].includes(row.m5))issues.push('m5');
 if(![0,1].includes(row.m6))issues.push('m6');
 if(row.m6===1&&row.m5!==1)issues.push('ordem_migracoes');
 if(row.m6===0&&row.subtitle_column!==0)issues.push('subtitle_sem_historico');
 if(row.m6===1&&row.subtitle_column!==1)issues.push('subtitle_marcado_sem_coluna');
 if(issues.length)throw Error('Divergências na 0005: '+issues.join(', ')+'. Nada foi alterado.');
 return row.m5===1?'already-recorded':'reconcile';
}
function checkDestination(){
 const contents=readFileSync(config,'utf8').split('\n');
 for(const line of ['name = "orquestra-homolog"',
  'database_name = "'+database+'"','database_id = "'+uuid+'"',
  'ENVIRONMENT = "homologation"']){
  if(!contents.includes(line))throw Error('Destino de homologação divergente: '+line);
 }
 const sql=readFileSync('database/migrations/'+migration,'utf8');
 for(const required of [
  'ALTER TABLE tables ADD COLUMN disabled_at TEXT;',
  'ALTER TABLE nfc_tags ADD COLUMN retired_at TEXT;',
  'ALTER TABLE nfc_tags ADD COLUMN replaced_by_tag_id TEXT;',
  'ALTER TABLE nfc_tags ADD COLUMN access_epoch INTEGER NOT NULL DEFAULT 1 CHECK(access_epoch > 0);',
  'ALTER TABLE client_sessions ADD COLUMN nfc_tag_id TEXT REFERENCES nfc_tags(id);',
  'ALTER TABLE client_sessions ADD COLUMN tag_access_epoch INTEGER;',
  'CREATE INDEX idx_client_sessions_tag_epoch ON client_sessions(nfc_tag_id,tag_access_epoch,revoked_at);',
  'ALTER TABLE table_sessions ADD COLUMN table_label_snapshot TEXT;',
  'UPDATE table_sessions SET table_label_snapshot=('
 ]){
  if(!sql.includes(required))throw Error('Migração 0005 mudou: revisão manual obrigatória.');
 }
}
function execute(sql){
 const p=spawnSync('npx',['wrangler','d1','execute',database,'--remote','--config',config,'--json','--command',sql],{
  encoding:'utf8',maxBuffer:6*1024*1024,env:process.env
 });
 if(p.error||p.status!==0)throw Error('Falha na consulta Wrangler/D1; verifique o log. Nenhum ajuste de histórico confirmado.');
 let output;
 try{output=JSON.parse(p.stdout);}catch{throw Error('Resposta Wrangler inválida. Histórico não confirmado.');}
 const block=Array.isArray(output)?output[0]:output;
 if(!block||block.success!==true||!Array.isArray(block.results))throw Error('Resultado D1 inconclusivo. Histórico não confirmado.');
 return block.results;
}
export function run(){
 checkDestination();
 if(!process.env.CLOUDFLARE_API_TOKEN||!process.env.CLOUDFLARE_ACCOUNT_ID)throw Error('Credenciais de homologação ausentes.');
 const before=execute(STATUS_SQL);
 if(before.length!==1)throw Error('Resultado de diagnóstico ambíguo. Nenhuma atualização.');
 const mode=evaluateSchema(before[0]);
 if(mode==='already-recorded'){
  console.log('0005 já registrada; estrutura verificada. Seguindo com o Wrangler.');
  return;
 }
 // Revalidar aspectos essenciais dentro do INSERT, sem sobrescrever outro registro.
 const insert=String.raw`INSERT INTO d1_migrations(name)
SELECT '0005_table_tag_management.sql'
WHERE NOT EXISTS(SELECT 1 FROM d1_migrations WHERE name='0005_table_tag_management.sql')
 AND (SELECT count(*) FROM pragma_table_info('tables') WHERE name='disabled_at' AND upper(type)='TEXT')=1
 AND (SELECT count(*) FROM pragma_table_info('nfc_tags') WHERE name='retired_at' AND upper(type)='TEXT')=1
 AND (SELECT count(*) FROM pragma_table_info('nfc_tags') WHERE name='replaced_by_tag_id' AND upper(type)='TEXT')=1
 AND (SELECT count(*) FROM pragma_table_info('nfc_tags') WHERE name='access_epoch' AND upper(type)='INTEGER' AND "notnull"=1 AND trim(dflt_value)='1')=1
 AND (SELECT count(*) FROM pragma_table_info('client_sessions') WHERE name='nfc_tag_id' AND upper(type)='TEXT')=1
 AND (SELECT count(*) FROM pragma_table_info('client_sessions') WHERE name='tag_access_epoch' AND upper(type)='INTEGER')=1
 AND (SELECT count(*) FROM pragma_foreign_key_list('client_sessions') WHERE "from"='nfc_tag_id' AND "table"='nfc_tags' AND "to"='id')=1
 AND (SELECT count(*) FROM pragma_index_info('idx_client_sessions_tag_epoch'))=3
 AND (SELECT count(*) FROM pragma_table_info('table_sessions') WHERE name='table_label_snapshot' AND upper(type)='TEXT')=1
 AND (SELECT count(*) FROM table_sessions WHERE table_label_snapshot IS NULL)=0
 AND (SELECT count(*) FROM pragma_table_info('restaurants') WHERE name='welcome_subtitle')=0`;
 execute(insert);
 const after=execute(STATUS_SQL);
 if(after.length!==1||evaluateSchema(after[0])!=='already-recorded')
  throw Error('Registro 0005 não confirmado. Deploy interrompido.');
 console.log('0005 verificada e regularizada SOMENTE em homologação; 0006 seguirá pelo Wrangler.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{run();}catch(error){console.error(String(error?.message??error));process.exitCode=1;}
}