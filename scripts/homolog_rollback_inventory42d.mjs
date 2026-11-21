/**
 * R04 — apenas consulta o histórico de deploy do Worker de homologação.
 * Não chama 'rollback', 'versions deploy', 'delete' ou 'deploy'.
 * Confirma existência de candidatos mas não sua compatibilidade real.
 */
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const CONFIG='services/api/wrangler.homolog.toml';
export function assertTarget(c){
 const lines=c.split(/\r?\n/).map(x=>x.trim());
 if(!lines.includes('name = "orquestra-homolog"')||
  !lines.includes('ENVIRONMENT = "homologation"')||
  !lines.includes('database_name = "orquestra-homolog-db"')||
  !lines.includes('database_id = "eb3fafcf-c853-40a1-8acb-38b5e9210284"'))
  throw Error('BLOCKED_TARGET');
}
export function inventoryFromJson(value){
 let obj;
 try{obj=JSON.parse(value);}catch{return {status:'UNKNOWN',count:null};}
 const entries=Array.isArray(obj)?obj:
  Array.isArray(obj?.deployments)?obj.deployments:
  Array.isArray(obj?.result)?obj.result:null;
 if(!entries)return {status:'UNKNOWN',count:null};
 // Count only, never show IDs or versions.
 return {status:entries.length>=2?'HISTORY_AVAILABLE':'INSUFFICIENT_HISTORY',count:entries.length};
}
export function runInventory({
 config=readFileSync(resolve(ROOT,CONFIG),'utf8'),
 run=(args)=>execFileSync('npx',args,{
  cwd:ROOT,encoding:'utf8',shell:false,timeout:30000,maxBuffer:128*1024,
  stdio:['ignore','pipe','pipe']
 })
}={}){
 assertTarget(config);
 const args=['--no-install','wrangler','deployments','list','--config',CONFIG,'--json'];
 try{return inventoryFromJson(run(args));}catch{return {status:'UNKNOWN',count:null};}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.env.ORQUESTRA_R04_INVENTORY!=='true')console.log('SKIP R04: exige ORQUESTRA_R04_INVENTORY=true');
 else{
  try{
   const result=runInventory();
   console.log('R04 Worker homolog | histórico somente leitura: '+result.status+
    ' | implantações contabilizadas: '+(result.count??'INDETERMINADO'));
   console.log('Rollback real NÃO EXECUTADO; compatibilidade de bindings, versão e schema requer prova separada.');
  }catch{console.log('R04 Worker homolog: UNKNOWN; configuração de destino inválida.');}
 }
}
