/**
 * ORQUESTRA R03 — consulta read-only ao D1 de HOMOLOGAÇÃO via Wrangler.
 *
 * Não cria/exporta/restaura dados, não consulta registros e não escreve SQL.
 * Captura respostas na memória, não exibe bookmark, ID, conta, token ou stderr.
 * Um resultado OK prova somente disponibilidade de Time Travel; NÃO prova restore.
 */
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const HOMOLOG_CONFIG='services/api/wrangler.homolog.toml';
export const HOMOLOG_DATABASE='orquestra-homolog-db';
export const HOMOLOG_ID='eb3fafcf-c853-40a1-8acb-38b5e9210284';
const prefix=['--no-install','wrangler','d1'];
const infoArgs=[...prefix,'info',HOMOLOG_DATABASE,'--config',HOMOLOG_CONFIG,'--json'];
const bookmarkArgs=[...prefix,'time-travel','info',HOMOLOG_DATABASE,'--config',HOMOLOG_CONFIG,'--json'];
export function validateHomologConfig(content){
 const lines=content.split(/\r?\n/).map(line=>line.trim());
 for(const exact of [
  'name = "orquestra-homolog"',
  'database_name = "'+HOMOLOG_DATABASE+'"',
  'database_id = "'+HOMOLOG_ID+'"',
  'ENVIRONMENT = "homologation"'
 ])if(!lines.includes(exact))throw Error('BLOCKED: config de homologação divergente');
 if((content.match(/\[\[d1_databases\]\]/g)??[]).length!==1)
  throw Error('BLOCKED: mais de um D1 configurado');
}
function findValue(value,key,depth=0){
 if(!value||typeof value!=='object'||depth>4)return undefined;
 if(Object.hasOwn(value,key)&&typeof value[key]==='string')return value[key];
 for(const child of Object.values(value)){
  const result=findValue(child,key,depth+1);
  if(result!==undefined)return result;
 }
 return undefined;
}
export function parseInfo(raw){
 let item;
 try{item=JSON.parse(raw);}catch{return {version:'unknown',nameMatch:false,idMatch:false};}
 const version=findValue(item,'version');
 const name=findValue(item,'name');
 const uuid=findValue(item,'uuid')??findValue(item,'id');
 return {
  // O API pode variar versões e nomenclatura. Não inferir suporte baseado
  // em "unknown": quem comprova a disponibilidade é o comando read-only.
  version:version==='production'?'production':version==='alpha'?'alpha':version==='beta'?'beta':'unknown',
  nameMatch:name===HOMOLOG_DATABASE,
  idMatch:uuid===HOMOLOG_ID
 };
}
export function hasBookmark(raw){
 try{
  const json=JSON.parse(raw);
  const value=typeof json==='string'?json:
   findValue(json,'bookmark')??findValue(json,'current_bookmark')??findValue(json,'currentBookmark');
  // Não divulgar bookmark, somente se o formato está presente.
  return typeof value==='string'&&/^[a-zA-Z0-9_-]{8,150}$/.test(value);
 }catch{return false;}
}
export function defaultRun(args){
 return execFileSync('npx',args,{
  cwd:ROOT,encoding:'utf8',shell:false,timeout:25000,
  maxBuffer:128*1024,stdio:['ignore','pipe','pipe']
 });
}
export function runD1Readonly({
 config=readFileSync(resolve(ROOT,HOMOLOG_CONFIG),'utf8'),
 run=defaultRun
}={}){
 validateHomologConfig(config);
 let metadata;
 try{metadata=parseInfo(run(infoArgs));}
 catch{return {gate:'NOT_VERIFIED',reason:'METADATA_QUERY_FAILED',metadataOk:false,bookmarkOk:false};}
 if(!metadata.idMatch||!metadata.nameMatch)
  return {gate:'NOT_VERIFIED',reason:'DATABASE_TARGET_UNCONFIRMED',metadataOk:false,bookmarkOk:false};
 if(metadata.version==='alpha')
  return {gate:'NOT_VERIFIED',reason:'LEGACY_D1_ALPHA',metadataOk:true,bookmarkOk:false};
 // "production", "beta" e versão ausente não recebem aprovação automática.
 // Tentamos SOMENTE a API read-only de bookmark; ela é a fonte de verdade.
 let bookmarkOk=false;
 try{bookmarkOk=hasBookmark(run(bookmarkArgs));}catch{}
 return {
  gate:bookmarkOk?'READONLY_VERIFIED':'NOT_VERIFIED',
  reason:bookmarkOk?'METADATA_AND_BOOKMARK_AVAILABLE':
   metadata.version==='unknown'?'BOOKMARK_UNAVAILABLE_VERSION_UNKNOWN':'BOOKMARK_UNAVAILABLE',
  metadataOk:true,bookmarkOk
 };
}
export function safeD1Report(result){
 const status=result.gate==='READONLY_VERIFIED'?'PASS':'PENDENTE';
 return [
  'ORQUESTRA 4.2-D R03 | D1 homologação | informações SOMENTE LEITURA',
  'Resultado: '+status+' | motivo: '+result.reason,
  'Alvo identificado: '+(result.metadataOk?'SIM':'NÃO'),
  'Time Travel bookmark consultável: '+(result.bookmarkOk?'SIM':'NÃO'),
  'Nenhuma linha, cookie, token, bookmark, exportação ou restore foi exibido.',
  'Restauração remota e RPO/RTO real NÃO TESTADOS.'
 ].join('\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.env.ORQUESTRA_D1_READONLY_ENABLED!=='true'){
  console.log('SKIP R03: exige ORQUESTRA_D1_READONLY_ENABLED=true');
 }else{
  try{
   const result=runD1Readonly();
   console.log(safeD1Report(result));
   if(result.gate!=='READONLY_VERIFIED')process.exitCode=1;
  }catch{
   console.log('R03 NÃO VERIFICADO: alvo de homologação não confirmado; nenhuma consulta executada.');
   process.exitCode=1;
  }
 }
}
