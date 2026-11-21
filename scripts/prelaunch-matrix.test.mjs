/**
 * Regra de integridade documental pré-publicação.
 * Não testa aplicação nem recursos externos: bloqueia apenas remoção silenciosa
 * de cenários/gates críticos durante revisões da matriz.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const matrix=readFileSync(new URL('../docs/MATRIZ_REGRESSAO_PRE_PUBLICACAO_2026-11-21.md',import.meta.url),'utf8');
function row(id){
 const pattern=new RegExp('^\\\\|\\\\s*'+id+'\\\\s*\\\\|','gm');
 const matches=[...matrix.matchAll(pattern)];
 assert.equal(matches.length,1,`A matriz deve conter exatamente uma linha ${id}`);
 return matrix.split('\n').find(line=>new RegExp('^\\\\|\\\\s*'+id+'\\\\s*\\\\|').test(line))||'';
}

test('mantém 20 jornadas de regressão e 10 gates documentados, sem duplicação',()=>{
 for(let i=1;i<=20;i++)assert.ok(row('R'+String(i).padStart(2,'0')).length>70);
 for(let i=1;i<=10;i++)assert.ok(row('G'+String(i).padStart(2,'0')).length>70);
});

test('reserva liberação oficial a aprovação de segurança, backup e produção',()=>{
 assert.match(row('G03'),/backup|Backup/);
 assert.match(row('G04'),/alerta|monitoramento|Observabilidade/);
 assert.match(row('G06'),/LGPD/);
 assert.match(row('G09'),/autorização explícita/);
 assert.match(row('G10'),/NÃO AUTORIZADO AINDA/);
 assert.match(matrix,/não haverá piloto|sem fase de piloto/i);
 assert.match(matrix,/NÃO EXECUTADO/);
});

test('declara explicitamente que cobertura de CI não comprova E2E Cloudflare',()=>{
 assert.match(matrix,/não equivale.*E2E/i);
 assert.match(matrix,/Cloudflare/);
 assert.match(matrix,/MANUAL \/ PENDENTE/);
});
