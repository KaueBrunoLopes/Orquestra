// Teste ponta a ponta local do Vértice, sem API simulada e sem Cloudflare remota.
// Sobe o Worker real (wrangler dev --local) com D1 local vazio + todas as migrações + a SPA de apps/web/dist,
// provisiona um admin TOORU fictício com TOTP e roda dois roteiros no Chromium:
//   scripts/fullstack/flow.e2e.mjs   — fluxo completo Admin → Restaurante → NFC → Fila → Indicadores → Equipe
//   scripts/fullstack/visual.e2e.mjs — varredura visual 360/390/1440, claro e escuro, em todos os painéis
// Pré-requisitos: npm ci, npm run build -w apps/web e Playwright com Chromium instalado.
// Uso: node scripts/vertice_fullstack_local.mjs [--out <pasta>] [--port 8799] [--only flow|visual]
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';

const arg=(name,def)=>{const i=process.argv.indexOf('--'+name);return i>0?process.argv[i+1]:def;};
const port=Number(arg('port','8799')),only=arg('only','');
const root=resolve('.'),dist=join(root,'apps/web/dist');
if(!existsSync(join(dist,'index.html')))throw Error('Rode antes: npm run build -w apps/web');
const dir=resolve(arg('out',mkdtempSync(join(tmpdir(),'vertice-fullstack-'))));mkdirSync(dir,{recursive:true});
for(const k of ['CLOUDFLARE_API_TOKEN','CLOUDFLARE_ACCOUNT_ID','CF_API_TOKEN','CF_ACCOUNT_ID'])delete process.env[k];
const env={...process.env,CI:'1',WRANGLER_SEND_METRICS:'false'};
const wrangler=join(dirname(createRequire(import.meta.url).resolve('wrangler/package.json')),'bin','wrangler.js');
const base=`http://127.0.0.1:${port}`;

// Configuração isolada: nomes e IDs fictícios, limites de taxa folgados para o roteiro, origem da tag HTTPS fictícia.
writeFileSync(join(dir,'wrangler.toml'),`name = "vertice-fullstack-local"
main = ${JSON.stringify(join(root,'services/api/src/index.ts'))}
compatibility_date = "2026-11-01"
[[d1_databases]]
binding = "DB"
database_name = "fullstack-local"
database_id = "00000000-0000-4000-8000-000000000077"
migrations_dir = ${JSON.stringify(join(root,'database/migrations'))}
[[durable_objects.bindings]]
name = "ROOMS"
class_name = "RestaurantHub"
[[migrations]]
tag = "v1"
new_sqlite_classes = ["RestaurantHub"]
[vars]
APP_ORIGIN = "${base}"
PUBLIC_TAG_ORIGIN = "https://mesa.vertice-teste.example"
ENVIRONMENT = "development"
CUSTOMER_IDENTITY_LEGAL_APPROVED = "true"
[assets]
directory = ${JSON.stringify(dist)}
binding = "ASSETS"
not_found_handling = "single-page-application"
run_worker_first = ["/api/*"]
[[ratelimits]]
name = "TAG_OPEN_LIMIT"
namespace_id = "26111801"
[ratelimits.simple]
limit = 1000
period = 60
[[ratelimits]]
name = "CLIENT_REQUEST_LIMIT"
namespace_id = "26111802"
[ratelimits.simple]
limit = 1000
period = 60
`);
const key=n=>randomBytes(n).toString('base64url');
const adminKey=key(32);
writeFileSync(join(dir,'.dev.vars'),[`ADMIN_ENCRYPTION_KEY=${adminKey}`,`STAFF_PIN_PEPPER=${key(48)}`,`STAFF_MFA_ENCRYPTION_KEY=${key(32)}`,`CUSTOMER_DATA_KEY=${key(32)}`].join('\n')+'\n',{mode:0o600});

const run=(cmd,args,opts={})=>{const r=spawnSync(cmd,args,{encoding:'utf8',env,timeout:180000,...opts});if(r.status!==0)throw Error(`${args.slice(0,3).join(' ')} falhou: ${(r.stderr||r.stdout).slice(-800)}`);return r.stdout;};
const prov=run(process.execPath,[join(root,'scripts/provision-admin.mjs')],{cwd:dir,env:{...env,TOORU_ADMIN_EMAIL:'admin.teste@vertice.example',TOORU_ADMIN_PASSWORD:'SenhaFicticia-2026-Teste',TOORU_ADMIN_ENCRYPTION_KEY:adminKey}});
writeFileSync(join(dir,'totp.secret'),prov.split('\n')[2].trim(),{mode:0o600});
const cfg=['--local','--config',join(dir,'wrangler.toml'),'--persist-to',join(dir,'state')];
run(process.execPath,[wrangler,'d1','migrations','apply','fullstack-local',...cfg]);
run(process.execPath,[wrangler,'d1','execute','fullstack-local',...cfg,'--file',join(dir,'bootstrap-admin.local.sql')]);

const dev=spawn(process.execPath,[wrangler,'dev',...cfg,'--port',String(port),'--ip','127.0.0.1'],{cwd:dir,env,stdio:['ignore','pipe','pipe']});
const log=[];dev.stdout.on('data',d=>log.push(String(d)));dev.stderr.on('data',d=>log.push(String(d)));
let code=1;
try{
 let ready=false;
 for(let i=0;i<90&&!ready;i++){try{ready=(await fetch(base+'/api/v1/health')).ok;}catch{}if(!ready)await new Promise(r=>setTimeout(r,1000));}
 if(!ready)throw Error('Worker local não respondeu: '+log.join('').slice(-1500));
 const child={...env,FS_DIR:dir,FS_BASE:base};
 const results={};
 for(const [name,file] of [['flow','scripts/fullstack/flow.e2e.mjs'],['visual','scripts/fullstack/visual.e2e.mjs']]){
  if(only&&only!==name)continue;
  if(name==='visual'&&!existsSync(join(dir,'fullstack_results.json')))throw Error('A varredura visual usa o estado criado pelo fluxo: rode sem --only ou com --only flow antes.');
  const r=spawnSync(process.execPath,[file,...(name==='visual'?[join(dir,'visual')]:[])],{cwd:root,env:child,stdio:'inherit',timeout:1500000});
  results[name]=r.status===0;
 }
 writeFileSync(join(dir,'.dev.log'),log.join(''));
 code=Object.values(results).every(Boolean)?0:1;
 console.log(`\nResultado: ${JSON.stringify(results)} · evidências em ${dir}`);
}finally{dev.kill('SIGTERM');}
process.exitCode=code;
