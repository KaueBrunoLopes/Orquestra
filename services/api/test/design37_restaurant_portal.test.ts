import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const ui=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');
const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
const live=readFileSync(new URL('../../../apps/web/src/restaurante/live.ts',import.meta.url),'utf8');

test('3.7-B1: sidebar recolhível, branding existente e navegação real',()=>{
 assert.match(ui,/sidebarCollapsed,setSidebarCollapsed/);
 assert.match(ui,/aria-controls="restaurant-navigation"/);
 assert.match(ui,/aria-expanded=\{!sidebarCollapsed\}/);
 assert.match(ui,/className=\{'portal restaurant-portal '/);
 assert.match(ui,/RestaurantBrand key=\{data\?\.logoUrl\?\?'sem-logo'\}/);
 assert.match(ui,/name=\{data\?\.restaurant\|\|'Restaurante'\} logoUrl=\{data\?\.logoUrl\}/);
 assert.match(ui,/onError=\{\(\)=>setImageError\(true\)\}/);
 assert.match(ui,/caption:'TURNO',items:\[\['dashboard','Mesas e chamados',LayoutGrid\]/);
 assert.match(ui,/if\(key!=='settings'\)clearPasswordFields\(\)/);
 assert.match(ui,/if\(key==='history'\)void loadHistory\(\)/);
 assert.match(ui,/if\(key==='devices'\)void loadSessions\(\)/);
 assert.match(api,/SELECT s\.id,s\.restaurant_id,s\.account_id,s\.expires_at,s\.revoked_at,r\.status,r\.timezone,r\.name,r\.logo_url,r\.primary_color,r\.accent_color/);
 assert.match(api,/return json\(\{restaurant:auth\.name,logoUrl:auth\.logo_url,primaryColor:auth\.primary_color,accentColor:auth\.accent_color,tables:tablesWithCustomers/);
 assert.match(api,/const tablesWithCustomers=withMenuActivity\.map/);
 assert.match(live,/logoUrl\?:string\|null;primaryColor\?:string;accentColor\?:string/);
});
test('3.7-B1: mapa de mesas à esquerda, coluna de chamados à direita e cartões clicáveis',()=>{
 const rooms=ui.indexOf('className="restaurant-rooms-glass"');
 const calls=ui.indexOf('className="restaurant-calls-glass"');
 assert.ok(rooms>0&&calls>rooms);
 assert.match(ui,/className="restaurant-table-grid" data-density=\{effectiveTableView\.toLowerCase\(\)\}/);
 assert.match(ui,/id=\{'restaurant-table-'\+t\.id\}/);
 assert.match(ui,/onClick=\{\(\)=>setSelectedTableId\(t\.id\)\}/);
 assert.match(ui,/role="dialog" aria-modal="true"/);
 assert.match(ui,/currentRequests\.length\?currentRequests\.map/);
 assert.match(ui,/onClick=\{\(\)=>void complete\(r\.id\)\}/);
 assert.match(ui,/Atender chamado/);
 assert.match(ui,/onClick=\{\(\)=>void release\(currentTable\)\}/);
 assert.match(ui,/key===['"]Escape['"]/);
 assert.match(ui,/pendingForTable\(t\.id,data\.pendingRequests\)/);
 assert.match(ui,/bill\?'Solicitou a conta':waiter\?'Chamou garçom'/);
 assert.match(ui,/t\.pending_count\?'Chamado pendente':menuViewActive\(/);
 assert.match(ui,/waitTimeLabel\(r\.created_at,clockMs\+serverOffsetMs\.current\)/);
});
test('3.7-B1: atendimento e liberação continuam na mesma API com confirmação de contas',()=>{
 assert.match(ui,/if\(item\?\.type==='BILL'&&!await askConfirm\(/);
 assert.match(ui,/\/restaurant\/requests\/\$\{id\}\/complete/);
 assert.match(ui,/await refresh\(\);setSelectedTableId\(null\)/);
 assert.match(ui,/disabled=\{busy\|\|!data\} onClick=\{\(\)=>void releaseAllTables\(\)\}/);
 assert.match(ui,/onClick=\{\(\)=>void logout\(\)\}/);
 assert.match(ui,/\/restaurant\/stream/);
 assert.match(ui,/applyRestaurantEvent\(snapshot\.current,event\)/);
 assert.match(ui,/snapshot\.current=dashboard;setData\(dashboard\)/);
 assert.match(ui,/if\(result\.newRequest\)\{notifyNewRequest\(\);scheduleSync\(\);\}/);
 assert.match(ui,/hasNewPendingRequests\(snapshot\.current,dashboard\)/);
 assert.match(ui,/if\(recoveredRequest\)notifyNewRequest\(\)/);
 assert.match(ui,/className="restaurant-sound" onClick=\{\(\)=>void activateSound\(true\)\}/);
 assert.match(ui,/role="status">Som não liberado neste dispositivo/);
 assert.match(api,/WHERE r\.restaurant_id=\? AND r\.status='PENDING'/);
 assert.match(api,/ORDER BY CASE WHEN r\.type='BILL' THEN 0 ELSE 1 END/);
});
test('3.7-B1: vidro/sombras/blur/skeleton responsivos, só no restaurante',()=>{
 assert.match(css,/ORQUESTRA 3\.7-B1/);
 assert.match(css,/\.restaurant-portal \.restaurant-ops-grid\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(310px,360px\)/);
 assert.match(css,/\.restaurant-portal\.is-collapsed\{grid-template-columns:84px/);
 assert.match(css,/\.restaurant-portal \.restaurant-rooms-glass/);
 assert.match(css,/\.restaurant-portal \.restaurant-calls-glass/);
 assert.match(css,/backdrop-filter:blur\(26px\) saturate\(145%\)/);
 assert.match(css,/box-shadow:0 25px 45px/);
 assert.match(css,/mask-image:linear-gradient/);
 assert.match(css,/\.restaurant-panel-loading \.restaurant-shimmer/);
 assert.match(css,/@media\(max-width:850px\)/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
 assert.match(ui,/if\(auth===null\)return <RestaurantLoading\/>/);
 assert.match(ui,/className="restaurant-inline-loading restaurant-panel-loading"/);
});


test('3.7-B1: cabeçalho horizontal compacto e mapa sem título Mesas duplicado',()=>{
 const heading=ui.slice(ui.indexOf('<header className="restaurant-topbar">'),ui.indexOf('</header>',ui.indexOf('<header className="restaurant-topbar">')));
 assert.match(heading,/className="restaurant-heading-inline"/);
 const title=heading.indexOf("className={tab==='dashboard'?'restaurant-central-title':undefined}");
 const context=heading.indexOf('{tab!==\'dashboard\'&&<span className="restaurant-heading-context"');
 const description=heading.indexOf('Acompanhe mesas e chamados em tempo real.');
 assert.ok(title>=0&&context>title&&description>context,'título operacional e descrição ficam na mesma região do cabeçalho');
 assert.ok(heading.includes('<span className="restaurant-central-prefix">CENTRAL OPERACIONAL / </span>{data?.restaurant||\'Restaurante\'}'),'título usa o nome público do restaurante');
 assert.ok(!heading.includes("'Gestão de mesas'"),'título anterior deve ser removido');
 assert.match(css,/\.restaurant-portal \.restaurant-heading-inline \.restaurant-central-title\{/);
 assert.match(ui,/<section className="restaurant-rooms-glass" aria-labelledby="restaurant-tables-title">/);
 assert.match(ui,/<h2 id="restaurant-tables-title">Mapa do salão<\/h2>/);
 assert.doesNotMatch(ui,/<h2 id="restaurant-tables-title">Mesas<\/h2>/);
 assert.match(ui,/disabled=\{busy\|\|!data\} onClick=\{\(\)=>void releaseAllTables\(\)\}/);
 assert.match(css,/\.restaurant-portal \.restaurant-heading-inline\{[\s\S]*?display:flex;align-items:baseline;flex-wrap:wrap/);
 assert.match(css,/\.restaurant-portal \.restaurant-map-intro\{[\s\S]*?display:flex;align-items:baseline;flex-wrap:wrap/);
 assert.match(css,/@media\(max-width:590px\)/);
});
