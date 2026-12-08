import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DEFAULT_NFC_BUTTON_ORDER,normalizeNfcButtonOrder,parseNfcButtonOrder} from '../src/nfcButtonOrder.ts';

const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
const client=readFileSync(new URL('../../../apps/web/src/cliente/Cliente.tsx',import.meta.url),'utf8');
const rest=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
const editor=readFileSync(new URL('../../../apps/web/src/restaurante/NfcButtonOrderEditor.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');
const ci=readFileSync(new URL('../../../.github/workflows/ci.yml',import.meta.url),'utf8');
const deploy=readFileSync(new URL('../../../.github/workflows/deploy-homolog.yml',import.meta.url),'utf8');

test('ordem original e fallback seguro quando não configurada',()=>{
 assert.deepEqual(DEFAULT_NFC_BUTTON_ORDER,['MENU','WAITER','BILL','QUICK']);
 assert.deepEqual(parseNfcButtonOrder(null),DEFAULT_NFC_BUTTON_ORDER);
 assert.deepEqual(parseNfcButtonOrder(''),DEFAULT_NFC_BUTTON_ORDER);
 assert.deepEqual(parseNfcButtonOrder('invalid-json'),DEFAULT_NFC_BUTTON_ORDER);
 assert.deepEqual(parseNfcButtonOrder('["MENU","MENU","BILL","QUICK"]'),DEFAULT_NFC_BUTTON_ORDER);
 assert.deepEqual(parseNfcButtonOrder(JSON.stringify(['QUICK','MENU','BILL','WAITER'])),['QUICK','MENU','BILL','WAITER']);
});

test('somente permutação completa de quatro botões pode ser salva',()=>{
 const input=['QUICK','BILL','MENU','WAITER'];
 assert.deepEqual(normalizeNfcButtonOrder(input),input);
 for(const bad of [null,{},[],['MENU','WAITER','BILL'],['MENU','WAITER','BILL','BILL'],['MENU','WAITER','BILL','OTHER'],['MENU','WAITER','BILL',1],['menu','WAITER','BILL','QUICK'],['MENU','WAITER','BILL','QUICK','OTHER']]){
  assert.equal(normalizeNfcButtonOrder(bad),null,JSON.stringify(bad));
 }
});

test('API versionada por restaurante e somente a preferência visual na tag pública',()=>{
 assert.match(api,/LEFT JOIN restaurant_nfc_button_order bo ON bo.restaurant_id=n.restaurant_id/);
 assert.match(api,/buttonOrder:parseNfcButtonOrder\(tag.nfc_button_order_json\)/);
 assert.match(api,/if\(m==='GET'&&p==='\/api\/v1\/restaurant\/nfc-button-order'\)/);
 assert.match(api,/if\(m==='PUT'&&p==='\/api\/v1\/restaurant\/nfc-button-order'\)/);
 assert.match(api,/const auth=await restaurantAuth\(req,db\),body=await readBody\(req\)/);
 assert.match(api,/normalizeNfcButtonOrder\(body.order\)/);
 assert.match(api,/WHERE restaurant_id=\?',auth.restaurant_id/);
 assert.match(api,/WHERE restaurant_nfc_button_order.version=\?/);
 assert.match(api,/if\(changes\(result\)!==1\)fail\(409,'NFC_BUTTON_ORDER_CONFLICT'\)/);
 assert.match(api,/NFC_BUTTON_ORDER_UPDATED/);
 assert.match(api,/throttle\(db,'nfc-button-order-update'/);
});

test('NFC renderiza botões segundo ordem real do DOM sem afetar as ações',()=>{
 assert.match(client,/buttonOrder\?:NfcButtonId\[\]/);
 assert.match(client,/normalizeNfcButtonOrder\(restaurant\?\.buttonOrder\)\?\?\[\.\.\.DEFAULT_NFC_BUTTON_ORDER\]/);
 assert.match(client,/buttonOrder.map\(action=>\{/);
 for(const id of DEFAULT_NFC_BUTTON_ORDER)assert.match(client,new RegExp("if\\(action==='"+id+"'\\)return"));
 assert.match(client,/\{restaurant\.menuUrl&&<a className="menu-link client-action client-action-light"/);
 assert.match(client,/if\(action==='QUICK'\)return restaurant.quickItems\?\.length\?<button/);
 assert.match(client,/onClick=\{\(\)=>request\('WAITER'\)\}/);
 assert.match(client,/onClick=\{toggleBill\}/);
 assert.match(client,/onClick=\{\(\)=>setQuickOpen\(true\)\}/);
 assert.match(client,/aria-haspopup="dialog" aria-expanded=\{quickOpen\}/);
 assert.match(client,/className="client-guest-launch" onClick=\{\(\)=>setGuestOpen\(true\)\}/);
 assert.doesNotMatch(client,/\.style\.order|style=\{\{order:/);
 assert.match(client,/serviceStatusMessage\(type,tablePending\[type\],hasPending\(type\),feedback\[type\]\)/);
});

test('configuração do restaurante tem salvamento, conflito, ordem padrão e controle de saída',()=>{
 assert.match(rest,/NfcButtonOrderEditor onDirtyChange=\{setNfcOrderDirty\}/);
 assert.match(rest,/tab==='client-page'&&\(nfcOrderDirty\|\|googleReviewDirty\)&&key!=='client-page'/);
 assert.match(editor,/\/restaurant\/nfc-button-order/);
 assert.match(editor,/body:JSON.stringify\(\{order:draft,version\}\)/);
 assert.match(editor,/NFC_BUTTON_ORDER_CONFLICT/);
 assert.match(editor,/const dirty=JSON.stringify\(draft\)!==JSON.stringify\(saved\)/);
 assert.match(editor,/Restaurar ordem padrão/);
 assert.match(editor,/aria-label=\{'Mover '\+LABELS\[id\]\+' para cima'\}/);
 assert.match(editor,/aria-label=\{'Mover '\+LABELS\[id\]\+' para baixo'\}/);
 assert.match(editor,/window.addEventListener\('beforeunload'/);
 assert.match(css,/\.restaurant-portal \.restaurant-nfc-order-row/);
 assert.match(css,/@media\(max-width:520px\)/);
 assert.match(ci,/python services\/api\/test\/design38_nfc_button_order_sql_test\.py/);
 assert.match(deploy,/python services\/api\/test\/design38_nfc_button_order_sql_test\.py/);
});
