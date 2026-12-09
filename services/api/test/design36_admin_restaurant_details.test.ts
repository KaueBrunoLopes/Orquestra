import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
const tabs=readFileSync(new URL('../../../apps/web/src/admin/AdminRestaurantTabs.tsx',import.meta.url),'utf8');
const audit=readFileSync(new URL('../../../apps/web/src/admin/AdminRestaurantAudit.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');
const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');

test('A5: cinco abas funcionais, navegação teclado e painéis acessíveis não desmontados',()=>{
 for(const [id,label] of [
  ['brand','Marca'],['tables','Mesas e NFC'],['access','Acessos'],['settings','Configurações'],['audit','Auditoria']
 ]){
  assert.match(tabs,new RegExp("key:'"+id+"',label:'"+label+"'"));
  assert.ok(admin.includes('id="admin-restaurant-panel-'+id+'"'));
  assert.ok(admin.includes('aria-labelledby="admin-restaurant-tab-'+id+'"'));
  assert.ok(admin.includes("hidden={restaurantTab!=='"+id+"'}"));
 }
 assert.match(tabs,/role="tablist"/);
 assert.match(tabs,/role="tab" aria-selected=/);
 assert.match(tabs,/aria-controls=/);
 for(const key of ['ArrowRight','ArrowLeft','Home','End'])assert.ok(tabs.includes(key));
 assert.match(tabs,/buttons.current\[next\]\?\.focus\(\)/);
 assert.match(css,/\.admin-portal \.admin-restaurant-pane\[hidden\]\{display:none!important\}/);
 assert.match(admin,/<AdminRestaurantTabs active=\{restaurantTab\} onChange=\{setRestaurantTab\}/);
});
test('A5: todos os controles anteriores permanecem conectados, sem novas operações ou endpoints NFC',()=>{
 for(const action of [
  'saveRestaurant()','setStatus(', 'resetCredential()','newTable','renameTable(table)',
  'manageTable(table,','createTag(table.id)','manageTag(tag,','replaceTag(tag)'
 ])assert.ok(admin.includes(action),'Ação não encontrada: '+action);
 for(const label of [
  'Criar mesa','Nova tag NFC','Substituir tag','Copiar URL desta tag','Bloquear mesa',
  'Gerar nova senha','Salvar personalização','Salvar configurações',
  'Ativar restaurante','Suspender restaurante'
 ])assert.ok(admin.includes(label),'Controle não encontrado: '+label);
 assert.match(admin,/onClick=\{\(\)=>void saveRestaurant\(\)\}/);
 assert.match(admin,/credential&&<div className="credential"/);
 assert.match(admin,/\[credential,setCredential\]=useState/);
 assert.match(admin,/role="tabpanel"/);
 assert.match(admin,/selectRestaurant\(id:string\)/);
 assert.match(admin,/hasUnsavedEdits&&!await askConfirm\(/);
 assert.match(admin,/setRestaurantTab\('brand'\)/);
 assert.match(admin,/setRestaurants\(previous=>previous.map\(item=>item.id===selected/);
});
test('A5: auditoria isolada pelo restaurante e autenticada pelo mesmo MFA existente',()=>{
 const guard=api.indexOf("if(p.startsWith('/api/v1/admin/'))");
 const auth=api.indexOf('const admin=await adminAuth(req,db)',guard);
 const route=api.indexOf("if(m==='GET'&&p==='/api/v1/admin/audit-logs')");
 assert.ok(guard>0&&auth>guard&&route>auth);
 assert.match(audit,/new URLSearchParams\(\{restaurantId,page:String\(page\)\}\)/);
 assert.match(audit,/api<ResponseData>\('\/admin\/audit-logs\?'\+params.toString\(\)\)/);
 assert.match(audit,/if\(!active\|\|!restaurantId\)return/);
 assert.match(audit,/setRows\(data.logs\)/);
 assert.match(audit,/request.current\+\+/);
 assert.match(admin,/restaurantId=\{selected\}/);
 assert.match(admin,/hidden=\{!!selected\|\|adminSection!=='analytics'\}/);
});
test('A5: rascunho, ID permanente e compatibilidade mobile preservados',()=>{
 assert.match(admin,/editMenu!==\(current.menu_url\|\|''\)/);
 assert.match(admin,/editWelcome!==\(current.welcome_message\|\|'Como podemos ajudar\?'\)/);
 assert.match(admin,/tablesRequest.current\+\+/);
 assert.match(admin,/URL permanente preservada/);
 assert.match(admin,/URL NFC/);
 assert.match(css,/\.admin-portal \.admin-restaurant-tabs\{display:flex/);
 assert.match(css,/@media\(max-width:550px\)\{[\s\S]*?\.admin-portal \.admin-restaurant-tabs button/);
 assert.match(css,/\.admin-portal \.admin-restaurant-hero :is\(button,a\):focus-visible/);
 assert.doesNotMatch(css,/\.client-app \.admin-restaurant-tabs/);
});
