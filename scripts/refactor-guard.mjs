#!/usr/bin/env node
/**
 * Proteção preventiva para PRs de refatoração do ORQUESTRA.
 *
 * Este programa SOMENTE LÊ um diff Git; não modifica repositório,
 * configurações, ambientes, credenciais ou arquivos.
 * Deve ser executado pelo workflow confiável da branch-base.
 */
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

export const MAX_CHANGED_FILES=12;
export const MAX_CHANGED_LINES=900;

export function protectedReason(path){
 if(!path||path.startsWith('/')||path.includes('..')||path.includes('\\')||/[\u0000-\u001f\u007f]/.test(path))return 'caminho inválido ou com caracteres de controle';
 if(path.startsWith('.github/'))return 'workflows, regras e automações precisam de PR próprio';
 if(path.startsWith('database/'))return 'banco e migrações estão fora do escopo da refatoração';
 if(path.startsWith('apps/web/public/'))return 'ativos públicos precisam de validação visual separada';
 if(path.startsWith('docs/spec_v1_2/'))return 'especificação histórica protegida';
 if(/^services\/api\/wrangler(?:\.[^/]*)?\.toml$/.test(path))return 'destinos Cloudflare e infraestrutura protegidos';
 if(/(^|\/)\.env(?:\.|$)/.test(path))return 'arquivos de ambiente protegidos';
 if(/(^|\/)package(?:-lock)?\.json$/.test(path))return 'dependências precisam de PR de atualização separado';
 if(/^scripts\/(?:provision-admin|reconcile-homolog-0005)/.test(path))return 'rotinas administrativas e de migração protegidas';
 if(path==='scripts/refactor-guard.mjs'||path==='scripts/refactor-guard.test.mjs')return 'o mecanismo de segurança precisa de PR próprio';
 if(['services/api/src/crypto.ts','services/api/src/platform.ts','apps/web/src/shared/api.ts'].includes(path))return 'segurança/contratos compartilhados exigem PR específico';
 return null;
}

// Git com -z: caminhos literais separados por NUL, mesmo contendo tab/quebra de linha.
// Formatos textuais sem -z poderiam permitir escapar de filtros por caminho.
export function nulFields(raw){
 if(raw==='')return [];
 if(!raw.endsWith('\0'))throw new Error('Diff Git NUL truncado/inválido.');
 return raw.slice(0,-1).split('\0');
}

export function parseNameStatus(raw){
 const parts=nulFields(raw);
 if(parts.length%2!==0)throw new Error('Diff name-status incompleto.');
 const out=[];
 for(let i=0;i<parts.length;i+=2){
  const status=parts[i],path=parts[i+1];
  if(!['A','M','D'].includes(status)||!path)throw new Error('Status/caminho inesperado no diff: bloquear.');
  out.push({status,path});
 }
 return out;
}

export function parseNumstat(raw){
 return nulFields(raw).map(field=>{
  const match=field.match(/^(\d+|-)\t(\d+|-)\t([\s\S]+)$/);
  if(!match||match[1]==='-'||match[2]==='-')throw new Error('Formato numstat inválido ou arquivo binário fora do escopo.');
  const added=Number(match[1]),deleted=Number(match[2]);
  if(!Number.isSafeInteger(added)||!Number.isSafeInteger(deleted))throw new Error('Contagem numstat inválida.');
  return {added,deleted,path:match[3]};
 });
}

export function checkScope({baseBranch,headBranch,changes,addedLines=0,deletedLines=0}){
 const errors=[];
 if(baseBranch!=='chore/homolog-cloudflare')errors.push('Refatoração não pode ter main/produção como destino.');
 if(!headBranch.startsWith('refactor/'))errors.push('Use branch específica com prefixo refactor/.');
 if(!changes.length)errors.push('Não há alterações para validar.');
 if(changes.length>MAX_CHANGED_FILES)errors.push(`PR grande: ${changes.length} arquivos; máximo ${MAX_CHANGED_FILES}.`);
 if(addedLines+deletedLines>MAX_CHANGED_LINES)errors.push(`PR grande: ${addedLines+deletedLines} linhas alteradas; máximo ${MAX_CHANGED_LINES}.`);
 for(const {status,path} of changes){
  const blocked=protectedReason(path);
  if(blocked)errors.push(`${path}: ${blocked}.`);
  if(status.startsWith('D')&&(path.startsWith('services/api/test/')||path.startsWith('apps/web/src/')&&/\.(?:test|spec)\.[jt]sx?$/.test(path))){
   errors.push(`${path}: não remover testes durante refatoração.`);
  }
 }
 return errors;
}

function git(args){
 return execFileSync('git',args,{encoding:'utf8',maxBuffer:5*1024*1024});
}

export function run(){
 const baseBranch=process.env.GUARD_BASE_BRANCH??'';
 const headBranch=process.env.GUARD_HEAD_BRANCH??'';
 const baseSha=process.env.GUARD_BASE_SHA??'';
 const headSha=process.env.GUARD_HEAD_SHA??'';
 if(!/^[a-f0-9]{40}$/i.test(baseSha)||!/^[a-f0-9]{40}$/i.test(headSha)){
  throw new Error('SHAs Git obrigatórios e inválidos: interrompendo por segurança.');
 }
 if(git(['rev-parse',headSha]).trim()!==headSha)throw new Error('Head não está disponível no checkout.');
 const range=`${baseSha}...${headSha}`;
 const changes=parseNameStatus(git(['diff','--name-status','-z','--no-renames',range]));
 const stats=parseNumstat(git(['diff','--numstat','-z','--no-renames',range]));
 const names=new Set(changes.map(change=>change.path));
 if(names.size!==changes.length||stats.length!==changes.length||stats.some(row=>!names.has(row.path)))throw new Error('Nomes do diff não coincidem; bloquear.');
 const added=stats.reduce((sum,row)=>sum+row.added,0);
 const deleted=stats.reduce((sum,row)=>sum+row.deleted,0);
 const errors=checkScope({baseBranch,headBranch,changes,addedLines:added,deletedLines:deleted});
 if(errors.length){
  process.stderr.write('REFATORAÇÃO BLOQUEADA (não houve alteração de código):\n'+errors.map(e=>' - '+e).join('\n')+'\n');
  process.exitCode=1;
  return;
 }
 process.stdout.write(`Guard aprovado: ${changes.length} arquivos; ${added} inclusões, ${deleted} remoções.\n`);
 process.stdout.write('AVISO: aprovação de escopo NÃO comprova equivalência funcional; CI, revisão e aceite humano continuam obrigatórios.\n');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{run();}catch(err){process.stderr.write(String(err)+'\n');process.exitCode=1;}
}
