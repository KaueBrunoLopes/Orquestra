import test from 'node:test';
import assert from 'node:assert/strict';
import {MAX_CHANGED_FILES,MAX_CHANGED_LINES,protectedReason,parseNameStatus,checkScope} from './refactor-guard.mjs';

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

test('parser de diff distingue adições, alterações e exclusões',()=>{
 assert.deepEqual(parseNameStatus('M\tapp/a.ts\nA\tapp/b.ts\nD\tservices/api/test/a.test.ts\n'),[
  {status:'M',path:'app/a.ts'}, {status:'A',path:'app/b.ts'},{status:'D',path:'services/api/test/a.test.ts'}
 ]);
});
