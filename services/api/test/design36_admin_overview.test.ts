import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {adminOverviewDayWindow,overviewCounts,ADMIN_OVERVIEW_SQL} from '../src/adminOverview.ts';

test('A2: dia global é São Paulo, virada do dia em UTC não troca "hoje" prematuramente',()=>{
 const before=adminOverviewDayWindow(new Date('2026-11-20T02:59:59.000Z'));
 assert.deepEqual(before,{day:'2026-11-19',start:'2026-11-19T03:00:00.000Z',
  end:'2026-11-20T03:00:00.000Z',timezone:'America/Sao_Paulo'});
 const after=adminOverviewDayWindow(new Date('2026-11-20T03:00:00.000Z'));
 assert.deepEqual(after,{day:'2026-11-20',start:'2026-11-20T03:00:00.000Z',
  end:'2026-11-21T03:00:00.000Z',timezone:'America/Sao_Paulo'});
 const year=adminOverviewDayWindow(new Date('2027-01-01T00:30:00Z'));
 assert.equal(year.day,'2026-12-31');
 assert.equal(year.end,'2027-01-01T03:00:00.000Z');
});
test('A2: cálculo de atendimento e ausência de denominador não inventam percentuais',()=>{
 assert.deepEqual(overviewCounts({restaurants:4,active_tables:13,requests_today:3,attended_today:1}),
  {restaurants:4,activeTables:13,requestsToday:3,attendedToday:1,attendanceRate:33.3});
 assert.equal(overviewCounts({restaurants:0,active_tables:0,requests_today:0,attended_today:0}).attendanceRate,null);
 assert.equal(overviewCounts({restaurants:1,active_tables:1,requests_today:4,attended_today:4}).attendanceRate,100);
 assert.throws(()=>overviewCounts({restaurants:0,active_tables:0,requests_today:1,attended_today:2}));
});
test('A2: query agrega dados da plataforma, evita restaurantes suspensos em mesas ativas',()=>{
 assert.match(ADMIN_OVERVIEW_SQL,/COUNT\(\*\) FROM restaurants/);
 assert.match(ADMIN_OVERVIEW_SQL,/r.status='ACTIVE' AND r.archived_at IS NULL AND t.status='ACTIVE' AND t.archived_at IS NULL AND t.disabled_at IS NULL/);
 assert.match(ADMIN_OVERVIEW_SQL,/created_at>=\? AND created_at<\?/);
 assert.match(ADMIN_OVERVIEW_SQL,/status='ATTENDED'/);
});
test('A2: API requer MFA; interface busca endpoint real e atualiza após mudanças',()=>{
 const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
 const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
 const cards=readFileSync(new URL('../../../apps/web/src/admin/AdminOverview.tsx',import.meta.url),'utf8');
 const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');
 const guard=api.indexOf("if(p.startsWith('/api/v1/admin/'))");
 const auth=api.indexOf('const admin=await adminAuth(req,db)',guard);
 const route=api.indexOf("if(m==='GET'&&p==='/api/v1/admin/overview')");
 assert.ok(guard>0&&auth>guard&&route>auth,'indicadores jamais públicos, sempre MFA');
 assert.match(api,/await one\(db,ADMIN_OVERVIEW_SQL,/);
 assert.match(admin,/api<AdminOverviewData>\('\/admin\/overview'\)/);
 assert.match(admin,/<AdminOverview data=\{overview\} loading=\{overviewLoading\} error=\{overviewError\}/);
 assert.match(admin,/void loadOverview\(\);setMessage\('Mesa cadastrada\.'/);
 assert.match(admin,/void loadOverview\(\);setMessage\('Operação da mesa concluída/);
 assert.match(cards,/Todos os restaurantes/);
 for(const label of ['Restaurantes','Mesas ativas','Chamados hoje','Taxa de atendimento'])assert.ok(cards.includes(label));
 assert.doesNotMatch(cards,/este mês|98,4%|\+12%|\+18%|Básico|Profissional/);
 assert.match(cards,/attendanceRate/);
 assert.match(css,/\.admin-portal \.admin-kpi-grid/);
 assert.match(css,/@media\(max-width:620px\)/);
});
