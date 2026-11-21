/**
 * ORQUESTRA/VÉRTICE — Etapas 1 e 2 sem interação humana.
 * Apenas testes locais e dry-run do Worker homolog. NUNCA faz deploy,
 * SQL remoto, login, restore D1 ou rollback Cloudflare.
 *
 * Único comando em CI: node scripts/finish_42d.mjs --ci
 */
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync,appendFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const CONFIG=join(ROOT,'services/api/wrangler.homolog.toml');
const lines=readFileSync(CONFIG,'utf8').split(/\r?\n/).map(s=>s.trim());
for(const value of [
 'name = "orquestra-homolog"',
 'database_name = "orquestra-homolog-db"',
 'ENVIRONMENT = "homologation"',
 'APP_ORIGIN = "https://orquestra-homolog.kauenegeko.workers.dev"'
])if(!lines.includes(value))throw Error('BLOCKED_WRANGLER_TARGET_MISMATCH');

const START=Date.now();
const results=[];
const node=process.execPath;
function execute(name,command,args,timeout=90000){
 const res=spawnSync(command,args,{
  cwd:ROOT,timeout,encoding:'utf8',maxBuffer:5_000_000,
  env:{...process.env,
   // Não encaminhar tokens Cloudflare aos subprocessos de ensaio local.
   CLOUDFLARE_API_TOKEN:'',CLOUDFLARE_ACCOUNT_ID:'',
   CLOUDFLARE_API_KEY:'',CLOUDFLARE_EMAIL:'',WRANGLER_SEND_METRICS:'false'
  }
 });
 const ok=res.status===0&&!res.error;
 results.push({name,result:ok?'PASS':'FAIL',durationMs:Math.max(0,Date.now()-START)});
 if(!ok){
  // Não exibir stdout/stderr: podem conter dados de configurações de CI.
  console.error('4.2-D gate FAILED: '+name+
   ' (ver log da etapa isolada para diagnóstico sem segredos)');
  process.exitCode=1;
 }
 return ok;
}
const scripts=[
 ['HTTP autenticado/WS/sessão/MFA, Worker real',
   node,['--experimental-strip-types','--test',
    'services/api/test/operational42d_auth_ws_direct.test.ts'],90000],
 ['Reconexão frontend real + Hub WebSocket + outbox',
   node,['--experimental-strip-types','--test',
    'services/api/test/operational42d_client_reconnect_direct.test.ts',
    'services/api/test/operational42d_hub_resilience.test.ts',
    'services/api/test/operational42d_outbox_resilience.test.ts'],90000],
 ['Isolamento e 48 mesas/8 restaurantes em SQLite',
   'python',['scripts/controlled_load42d.py'],90000],
 ['Checkpoint WAL, idempotência e restauração isolada',
   'python',['scripts/crisis_recovery42d.py'],90000],
 ['Snapshot, checksum e crash SQLite sintético',
   'python',['scripts/resilience_restore42d.py'],90000],
 ['Compatibilidade SQL da versão anterior com 13 migrations',
   'python',['scripts/rollback_compat42d.py'],90000]
];
for(const [name,cmd,args,timeout] of scripts){
 if(!execute(name,cmd,args,timeout))break;
}
let buildDir;
if(!process.exitCode){
 buildDir=mkdtempSync(join(tmpdir(),'orquestra-42d-dry-run-'));
 try{
  execute('Empacotamento de homologação com Wrangler --dry-run (SEM DEPLOY)',
   'npx',['--no-install','wrangler','deploy','--dry-run',
    '--config','services/api/wrangler.homolog.toml','--outdir',buildDir],120000);
 }finally{
  rmSync(buildDir,{recursive:true,force:true});
 }
}
const pass=results.every(r=>r.result==='PASS')&&results.length===scripts.length+1;
const summary=[
 '## ORQUESTRA · 4.2-D · Etapas 1 e 2 (homologação, CI)',
 '',
 '| Prova | Resultado |',
 '|---|---|',
 ...results.map(r=>'| '+r.name.replace(/\|/g,'/')+' | '+r.result+' |'),
 '',
 '**Resultado local:** '+(pass?'PASS':'FAIL'),
 '',
 '**Escopo:** Worker HTTP autenticado com D1/Hub em fixtures, reconexão do frontend, carga',
 'SQLite, recuperação isolada e rollback de queries históricas. O empacotamento usa',
 '`wrangler deploy --dry-run` **sem publicar**.',
 '',
 '**NÃO EXECUTADOS:** login/WebSocket REMOTO com contas reais de homologação, p95 HTTP',
 'Cloudflare, restore Time Travel remoto, rollback remoto de Worker. Nenhum SLA RPO/RTO',
 'remoto pode ser inferido do resultado local.',
 '',
 '**Estado de lançamento:** a liberação comercial continua condicionada a critérios',
 'externos, aprovação formal e riscos remotos não exercitados.',
 ''
].join('\n');
console.log('ORQUESTRA 4.2-D — '+(pass?'PASS LOCAL':'FAIL LOCAL')+
 ' | '+results.map(r=>r.result).join('/')+
 ' | Sem ações mutantes remotas.');
if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary);
if(!pass)process.exitCode=1;
