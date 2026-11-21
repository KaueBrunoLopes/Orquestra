import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {MAX_CHANGED_FILES,MAX_CHANGED_LINES,protectedReason,parseNameStatus,parseNumstat,nulFields,checkScope} from './refactor-guard.mjs';

const valid={baseBranch:'chore/homolog-cloudflare',headBranch:'refactor/extrair-componentes',changes:[{status:'M',path:'apps/web/src/restaurante/Restaurante.tsx'},{status:'A',path:'apps/web/src/restaurante/components/Panel.tsx'}],addedLines:100,deletedLines:200};

test('permite extração coesa em homologação sem alterar dados ou configuração',()=>{
 assert.deepEqual(checkScope(valid),[]);
 assert.equal(protectedReason('apps/web/src/cliente/Cliente.tsx'),null);
});

test('bloqueia uso de main ou branch sem prefixo de refatoração',()=>{
 assert.match(checkScope({...valid,baseBranch:'main'}).join(' '),/main\/produção/);
 assert.match(checkScope({...valid,headBranch:'feature/new-buttons'}).join(' '),/refactor\//);
});

test('impede migrar banco, mudar credenciais, dependências, workflows e destino Worker',()=>{
 const blocked=[
  'database/migrations/0011_sensitive.sql','.github/workflows/ci.yml',
  'services/api/wrangler.homolog.toml','services/api/wrangler.toml',
  'package-lock.json','apps/web/package.json','.env.production',
  'apps/web/public/tooru-mark.svg','scripts/provision-admin.mjs',
  'scripts/reconcile-homolog-0005.mjs','services/api/src/crypto.ts',
  'services/api/src/platform.ts','apps/web/src/shared/api.ts',
  'scripts/refactor-guard.mjs','docs/spec_v1_2/13_Checklist_Aprovacao.md'
 ];
 for(const path of blocked)assert.ok(protectedReason(path),path);
 const errors=checkScope({...valid,changes:blocked.map(path=>({status:'M',path}))});
 assert.ok(errors.length>=blocked.length);
});

test('recusa remoção de testes, mudanças excessivas e mudanças vazias',()=>{
 assert.match(checkScope({...valid,changes:[{status:'D',path:'services/api/test/teste.test.ts'}]}).join(' '),/não remover testes/);
 assert.match(checkScope({...valid,changes:Array.from({length:MAX_CHANGED_FILES+1},(_,i)=>({status:'A',path:`src/new${i}.ts`}))}).join(' '),/PR grande/);
 assert.match(checkScope({...valid,addedLines:MAX_CHANGED_LINES+1}).join(' '),/linhas alteradas/);
 assert.match(checkScope({...valid,changes:[]}).join(' '),/Não há alterações/);
});

test('parser NUL de diff distingue A/M/D e nomes literais seguros',()=>{
 assert.deepEqual(parseNameStatus('M\0app/a.ts\0A\0app/b.ts\0D\0services/api/test/a.test.ts\0'),[
  {status:'M',path:'app/a.ts'}, {status:'A',path:'app/b.ts'},{status:'D',path:'services/api/test/a.test.ts'}
 ]);
 assert.deepEqual(parseNumstat('2\t3\tapp/a.ts\0'+'1\t0\tapp/b.ts\0'),[
  {added:2,deleted:3,path:'app/a.ts'},{added:1,deleted:0,path:'app/b.ts'}
 ]);
 assert.deepEqual(nulFields(''),[]);
});

test('falso caminho com newline, tab, diff truncado, status especial e binário falham fechados',()=>{
 const injected='apps/web/src/cliente/Cliente.tsx\n.github/workflows/ci.yml';
 assert.deepEqual(parseNameStatus('M\0'+injected+'\0'),[{status:'M',path:injected}]);
 assert.match(protectedReason(injected),/controle/);
 assert.match(protectedReason('app/foo\tbar.ts'),/controle/);
 assert.throws(()=>parseNameStatus('M\0app/a.ts'),/truncado/);
 assert.throws(()=>parseNameStatus('R100\0app/a.ts\0'),/inesperado/);
 assert.throws(()=>parseNameStatus('M\0app/a.ts\0A\0'),/incompleto/);
 assert.throws(()=>parseNumstat('-\t-\tassets/image.png\0'),/binário/);
 assert.throws(()=>parseNumstat('1\t0\tfile.ts'),/truncado/);
 assert.throws(()=>parseNumstat('9007199254740992\t0\tfile.ts\0'),/Contagem/);
});


const guardScript=fileURLToPath(new URL('./refactor-guard.mjs',import.meta.url));
function git(dir,...args){return execFileSync('git',args,{cwd:dir,encoding:'utf8'}).trim();}
function createGitFixture(t){
 const root=mkdtempSync(join(tmpdir(),'orquestra-refactor-guard-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 git(root,'init','-q');
 git(root,'config','user.email','security-test@example.invalid');
 git(root,'config','user.name','Git Guard Test');
 const main=join(root,'apps/web/src/restaurante/Card.tsx');
 mkdirSync(dirname(main),{recursive:true});
 writeFileSync(main,"export const Card='Original';\n");
 git(root,'add','.');
 git(root,'commit','-qm','base');
 return {root,base:git(root,'rev-parse','HEAD')};
}
function checkGitFixture(fixture,branch='refactor/isolar-card'){
 const head=git(fixture.root,'rev-parse','HEAD');
 return spawnSync(process.execPath,[guardScript],{
  cwd:fixture.root,encoding:'utf8',
  env:{...process.env,GUARD_BASE_BRANCH:'chore/homolog-cloudflare',GUARD_HEAD_BRANCH:branch,GUARD_BASE_SHA:fixture.base,GUARD_HEAD_SHA:head}
 });
}
test('integração: valida alterações REAIS com git diff -z sem gravar no repo',t=>{
 const fixture=createGitFixture(t);
 const file=join(fixture.root,'apps/web/src/restaurante/Card.tsx');
 writeFileSync(file,"export const Card='Refatorado';\n");
 git(fixture.root,'add','.');
 git(fixture.root,'commit','-qm','mover componente');
 const before=git(fixture.root,'status','--porcelain');
 const check=checkGitFixture(fixture);
 assert.equal(check.status,0,check.stderr);
 assert.match(check.stdout,/Guard aprovado:/);
 assert.equal(git(fixture.root,'status','--porcelain'),before);
});
test('integração: recusa mudança real em migrações mesmo com código permitido',t=>{
 const fixture=createGitFixture(t);
 const path=join(fixture.root,'database/migrations/9999_blocked.sql');
 mkdirSync(dirname(path),{recursive:true});
 writeFileSync(path,'CREATE TABLE unexpected(id TEXT);\n');
 git(fixture.root,'add','.');
 git(fixture.root,'commit','-qm','tentativa de migracao');
 const check=checkGitFixture(fixture);
 assert.equal(check.status,1);
 assert.match(check.stderr,/database\/migrations\/9999_blocked\.sql/);
});
test('integração: bloqueia arquivo com newline sem confundir filtros de caminho',t=>{
 const fixture=createGitFixture(t);
 const path=join(fixture.root,'apps/web/src/restaurante/nome\n.github/workflows/ci.yml');
 mkdirSync(dirname(path),{recursive:true});
 writeFileSync(path,'conteudo inesperado\n');
 git(fixture.root,'add','.');
 git(fixture.root,'commit','-qm','nome complexo');
 const check=checkGitFixture(fixture);
 assert.equal(check.status,1);
 assert.match(check.stderr,/caracteres de controle/);
});
test('integração: impede refatoração diretamente na main',t=>{
 const fixture=createGitFixture(t);
 const file=join(fixture.root,'apps/web/src/restaurante/Card.tsx');
 writeFileSync(file,"export const Card='Refatorado';\n");
 git(fixture.root,'add','.');
 git(fixture.root,'commit','-qm','update');
 const check=checkGitFixture(fixture,'feature/unprotected');
 assert.equal(check.status,1);
 assert.match(check.stderr,/refactor\//);
});
