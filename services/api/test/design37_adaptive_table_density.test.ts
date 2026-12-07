import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AUTO_COMPACT_MIN_TABLES,isTableViewMode,resolveTableViewMode,compactWaitTimeLabel} from '../../../apps/web/src/restaurante/tableView.ts';

const ui=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');
const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');

test('modo adaptativo com limiar de 12/13 mesas e precedência manual',()=>{
 assert.equal(AUTO_COMPACT_MIN_TABLES,13);
 for(const n of [0,1,7,12])assert.equal(resolveTableViewMode('AUTO',n),'COMFORTABLE');
 for(const n of [13,25,60,140])assert.equal(resolveTableViewMode('AUTO',n),'COMPACT');
 for(const n of [0,12,100]){
  assert.equal(resolveTableViewMode('COMFORTABLE',n),'COMFORTABLE');
  assert.equal(resolveTableViewMode('COMPACT',n),'COMPACT');
 }
 for(const pref of ['AUTO','COMPACT','COMFORTABLE'])assert.equal(isTableViewMode(pref),true);
 for(const pref of ['CONCISE','comPACT',null,{},'',3])assert.equal(isTableViewMode(pref),false);
});
test('tempo compacto somente do chamado e relógio sincronizado, nunca de ocupação',()=>{
 const now=Date.parse('2026-11-20T21:00:00Z');
 assert.equal(compactWaitTimeLabel('2026-11-20T20:59:59Z',now),'1 s');
 assert.equal(compactWaitTimeLabel('2026-11-20T20:58:00Z',now),'2 min');
 assert.equal(compactWaitTimeLabel('2026-11-20T19:56:00Z',now),'1 h 4 m');
 assert.equal(compactWaitTimeLabel('2026-11-20T22:00:00Z',now),'0 s');
 assert.equal(compactWaitTimeLabel('invalid',now),'—');
 assert.equal(compactWaitTimeLabel('2026-11-20T20:59:59Z',Number.NaN),'—');
 assert.match(ui,/pending.length>0&&<span className="restaurant-compact-wait"/);
 assert.match(ui,/compactWaitTimeLabel\(pending\[0\]\.created_at,clockMs\+serverOffsetMs\.current\)/);
});
test('três modos acessíveis em Mesas e Configurações, salvos por restaurante',()=>{
 assert.match(ui,/data-density=\{effectiveTableView.toLowerCase\(\)\}/);
 assert.match(ui,/resolveTableViewMode\(settings\.tableViewMode,data\?\.tables\.length\|\|0\)/);
 assert.match(ui,/role="group" aria-label="Tamanho dos cartões das mesas"/);
 assert.match(ui,/aria-pressed=\{settings\.tableViewMode===mode\}/);
 assert.match(ui,/disabled=\{tableViewSaving\|\|!settingsLoaded\}/);
 assert.match(ui,/onClick=\{\(\)=>void saveTableViewMode\(mode\)\}/);
 assert.match(ui,/value=\{settings\.tableViewMode\} disabled=\{tableViewSaving\|\|!settingsLoaded\}/);
 assert.match(ui,/patch\('\/restaurant\/settings',\{tableViewMode:mode\}\)/);
 assert.match(ui,/setSettings\(previous=>\(\{\.\.\.previous,tableViewMode:mode\}\)\)/);
 assert.match(ui,/if\(tableViewSaving\|\|!settingsLoaded\|\|mode===settings\.tableViewMode\)return/);
 assert.match(ui,/tab==='dashboard'&&\(!data\|\|!settingsLoaded\?<section/);
 assert.match(api,/SELECT sound_enabled,sound_id,table_view_mode FROM restaurant_settings WHERE restaurant_id=\?/);
 assert.match(api,/tableViewMode:settings\?\.table_view_mode\|\|'AUTO'/);
 assert.match(api,/const auth=await restaurantAuth\(req,db\),body=await readBody\(req\)/);
 assert.ok(api.includes("if(viewUpdate&&!(typeof body.tableViewMode==='string'&&['AUTO','COMFORTABLE','COMPACT'].includes(body.tableViewMode)))fail(422,'INVALID_SETTINGS')"));
 assert.match(api,/INSERT INTO restaurant_settings\(restaurant_id,table_view_mode,updated_at\)/);
 assert.match(api,/ON CONFLICT\(restaurant_id\) DO UPDATE SET table_view_mode=excluded\.table_view_mode/);
 assert.match(api,/if\(soundUpdate\)await exec/);
 assert.match(api,/if\(viewUpdate\)await exec/);
 assert.match(ui,/patch\('\/restaurant\/settings',\{soundEnabled:next\.soundEnabled,soundId:next\.soundId\}\)/);
});
test('cards compactos conservam status sem texto visual, e mesmo modal de atender chamado',()=>{
 assert.match(ui,/effectiveTableView==='COMPACT'/);
 assert.match(ui,/className="restaurant-compact-number"/);
 assert.match(ui,/className="restaurant-compact-meta"/);
 assert.match(ui,/t\.status==='BLOCKED'\?'blocked':bill\?'bill':waiter\?'waiter':quick\?'quick':t\.occupancy_id\?'occupied':'free'/);
 assert.match(ui,/currentRequests\.length\?currentRequests\.map/);
 assert.match(ui,/onClick=\{\(\)=>setSelectedTableId\(t\.id\)\}/);
 assert.match(ui,/onClick=\{\(\)=>void complete\(r\.id\)\}/);
 assert.match(ui,/if\(item\?\.type==='BILL'&&!await askConfirm\(/);
 assert.match(css,/\.restaurant-portal \.restaurant-table-grid\[data-density="compact"\]/);
 assert.match(css,/height:64px;min-height:64px/);
 assert.match(css,/\.restaurant-portal \.restaurant-compact-content/);
 assert.match(css,/\.restaurant-portal \.restaurant-table-tile\.bill/);
 assert.match(css,/\.restaurant-portal \.restaurant-table-tile\.waiter/);
 assert.match(css,/\.restaurant-portal \.restaurant-table-tile\.free/);
 assert.match(css,/\.restaurant-portal \.restaurant-table-tile\.blocked/);
 assert.match(css,/@media\(max-width:590px\)/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
});

test('seletor de densidade fica à esquerda de liberar todas as mesas no cabeçalho',()=>{
 const start=ui.indexOf('className="restaurant-section-header restaurant-map-header"');
 const end=ui.indexOf('className="restaurant-map-legend"',start);
 assert.ok(start>=0&&end>start,'cabeçalho e legenda existem');
 const section=ui.slice(start,end);
 const actions=section.indexOf('className="restaurant-map-actions"');
 const modes=section.indexOf('className="restaurant-density-modes"');
 const release=section.indexOf('onClick={()=>void releaseAllTables()}');
 assert.ok(actions>=0&&modes>actions&&release>modes,'seletor antecede liberar mesas dentro das mesmas ações');
 assert.equal((ui.match(/className="restaurant-density-toolbar"/g)||[]).length,1,'não renderizar seletor duplicado');
 assert.match(section,/className="restaurant-density-hint sr-only" role="status"/);
 assert.match(css,/\.restaurant-portal \.restaurant-map-actions\{[\s\S]*?display:flex;align-items:center;justify-content:flex-end/);
 assert.match(css,/@media\(max-width:720px\)/);
 assert.match(ui,/onClick=\{\(\)=>void saveTableViewMode\(mode\)\}/);
 assert.match(ui,/onClick=\{\(\)=>void releaseAllTables\(\)\}/);
});
