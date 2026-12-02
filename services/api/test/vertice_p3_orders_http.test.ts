/** P3 — Worker real sobre SQLite descartável, sem acesso à Cloudflare. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';
const root=new URL('../../../',import.meta.url),dir=new URL('database/migrations/',root);
const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync(new URL(f,dir),'utf8'));
type Bound={sql:string;args:any[]};
function prepare(sql:string,args:any[]=[]):any{return {sql,args,bind:(...v:any[])=>prepare(sql,v.map(x=>x===undefined?null:typeof x==='boolean'?Number(x):x)),
 first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),
 run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})};}
const DB={prepare,batch:async(list:Bound[])=>{
 db.exec('BEGIN');try{const result=list.map(q=>({meta:{changes:Number(db.prepare(q.sql).run(...q.args).changes)}}));db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}
}};
const out=await build({entryPoints:[decodeURIComponent(new URL('../src/index.ts',import.meta.url).pathname).replace(/^\/([A-Za-z]:)/,'$1')],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
const worker=(await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'))).default;
const origin='https://orquestra-homolog.test',at=new Date().toISOString(),later=new Date(Date.now()+86400_000).toISOString();
const env={DB,APP_ORIGIN:origin,ENVIRONMENT:'homologation',ROOMS:{idFromName:(s:string)=>s,get:()=>({fetch:async()=>new Response('ok')})}};
const waits:Promise<unknown>[]=[];const ctx={waitUntil:(p:Promise<unknown>)=>waits.push(p)};
const sha=(v:string)=>createHash('sha256').update(v).digest('hex');
const pid='vmp_11111111-1111-4111-8111-111111111111',cid='vmc_11111111-1111-4111-8111-111111111111';
const tag=(t:string)=>'tag-'+t+'-abcdefghijklmnopqrstuvwxyz012345';
for(const t of ['a','b']){
 const rid='rst_'+t;
 db.prepare('INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)').run(rid,'rest-'+t,'Restaurant '+t,at);
 db.prepare('INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)').run('tbl_'+t,rid,'01',at);
 db.prepare('INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)').run('tag_'+t,rid,'tbl_'+t,tag(t),at);
 db.prepare('INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)').run('occ_'+t,rid,'tbl_'+t,at);
 db.prepare('INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch) VALUES(?,?,?,?,1,?,?,1)').run('guest_'+t,rid,'occ_'+t,sha('guest-token-'+t),at,'tag_'+t);
 db.prepare('INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES(?,?,?)').run('acc_'+t,rid,'x');
 db.prepare('INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?,?)').run('rs_'+t,rid,'acc_'+t,sha('portal-token-'+t),at,later,at);
 db.prepare('INSERT INTO vertice_restaurant_modules(restaurant_id,menu_enabled,orders_enabled,staff_enabled,updated_at) VALUES(?,?,?,?,?)').run(rid,1,0,1,at);
 db.prepare("INSERT INTO vertice_order_settings(restaurant_id,order_mode,nfc_needs_approval,updated_at) VALUES(?,'BOTH',1,?)").run(rid,at);
 db.prepare("INSERT INTO vertice_staff_members(id,restaurant_id,display_name,role,pin_hash,pin_salt,created_at,updated_at) VALUES(?,?,?,'WAITER',?,?,?,?)").run('vst_'+t,rid,'Garçom '+t,'x'.repeat(64),'y'.repeat(24),at,at);
 db.prepare('INSERT INTO vertice_staff_devices(id,restaurant_id,device_token_digest,label,authorized_at) VALUES(?,?,?,?,?)').run('vsd_'+t,rid,sha('device-token-'+t),'Aparelho',at);
 db.prepare('INSERT INTO vertice_staff_sessions(id,restaurant_id,staff_id,device_id,token_digest,created_at,expires_at) VALUES(?,?,?,?,?,?,?)').run('vss_'+t,rid,'vst_'+t,'vsd_'+t,sha('staff-token-'+t),at,later);
}
db.prepare("INSERT INTO vertice_menu_categories(id,restaurant_id,name,created_at,updated_at) VALUES(?,'rst_a','Pratos',?,?)").run(cid,at,at);
db.prepare("INSERT INTO vertice_menu_products(id,restaurant_id,category_id,name,price_cents,created_at,updated_at) VALUES(?,'rst_a',?,'Prato do dia',1299,?,?)").run(pid,cid,at,at);
const staff=(t:string)=>`tooru_staff=staff-token-${t}; tooru_vdev=device-token-${t}`;
const guest=(t:string)=>'tooru_client=guest-token-'+t;
const pStaff=(t:string)=>'/api/v1/vertice/orders/tables/tbl_'+t;
const pGuest=(t:string)=>'/api/v1/public/tags/'+tag(t)+'/vertice/orders';
async function call(path:string,cookie:string,body?:unknown,csrf?:string|null,method?:string){
 const headers:Record<string,string>={cookie,'cf-connecting-ip':'198.51.100.7'};
 if(body!==undefined){headers.origin=origin;headers['content-type']='application/json';if(csrf)headers['x-csrf-token']=csrf;}
 const res=await worker.fetch(new Request(origin+path,{method:method??(body===undefined?'GET':'POST'),headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx);
 const value=await res.text();return {status:res.status,data:value?JSON.parse(value):null};
}
const cmd=(key:string,version:number,productRevision=1,seatNumber:number|null=1)=>({idempotencyKey:key.padEnd(24,'0'),expectedVersion:version,items:[{productId:pid,productRevision,quantity:2,seatNumber,note:'Sem cebola'}]});
const count=(table:string)=>Number((db.prepare('SELECT count(*) AS n FROM '+table).get() as any).n);
test('P3: módulos OFF, CSRF, rodada, replay, concorrência, NFC coletivo, preço e bloqueio de BILL',async()=>{
 assert.equal((await call(pStaff('a')+'/context',staff('a'))).status,404);
 assert.equal((await call(pGuest('a')+'/context',guest('a'))).status,404);
 assert.equal(count('vertice_checks'),0);
 db.exec('UPDATE vertice_restaurant_modules SET orders_enabled=1');
 assert.equal((await call(pStaff('a')+'/context',staff('b'))).status,409);
 assert.equal((await call(pGuest('b')+'/context',guest('a'))).status,409);
 const start=await call(pStaff('a')+'/context',staff('a'));assert.equal(start.status,200);assert.equal(start.data.expectedVersion,0);
 const csrf=start.data.csrfToken,first=cmd('first',0);
 assert.equal((await call(pStaff('a')+'/rounds',staff('a'),first,null)).status,403);
 const a=await call(pStaff('a')+'/rounds',staff('a'),first,csrf);
 assert.equal(a.status,201,JSON.stringify(a.data));assert.equal(a.data.totalCents,2598);
 assert.equal(count('vertice_checks'),1);assert.equal(count('vertice_order_items'),1);
 const replay=await call(pStaff('a')+'/rounds',staff('a'),first,csrf);
 assert.equal(replay.status,200);assert.equal(replay.data.roundId,a.data.roundId);assert.equal(replay.data.reused,true);
 const altered={...first,items:[{...first.items[0],quantity:3}]};
 assert.equal((await call(pStaff('a')+'/rounds',staff('a'),altered,csrf)).data.error.code,'IDEMPOTENCY_CONFLICT');
 const pair=await Promise.all([call(pStaff('a')+'/rounds',staff('a'),cmd('race-a',1),csrf),call(pStaff('a')+'/rounds',staff('a'),cmd('race-b',1),csrf)]);
 assert.deepEqual(pair.map(x=>x.status).sort(),[201,409]);assert.equal(count('vertice_order_items'),2);
 db.exec("UPDATE vertice_menu_products SET price_cents=1500,revision=2 WHERE restaurant_id='rst_a'");
 assert.equal((await call(pStaff('a')+'/rounds',staff('a'),cmd('stale-price',2),csrf)).data.error.code,'PRODUCT_CHANGED');
 const gc=await call(pGuest('a')+'/context',guest('a'));assert.equal(gc.status,200);assert.equal(gc.data.expectedVersion,2);
 assert.equal('seatCount' in gc.data,false);assert.equal('totalCents' in gc.data,false);
 const nf=cmd('nfc-order',2,2,null);
 assert.equal((await call(pGuest('a')+'/rounds',guest('a'),{...nf,items:[{...nf.items[0],seatNumber:1}]},gc.data.csrfToken)).status,422);
 assert.equal((await call(pGuest('a')+'/rounds',guest('a'),nf,csrf)).status,403);
 const n=await call(pGuest('a')+'/rounds',guest('a'),nf,gc.data.csrfToken);
 assert.equal(n.status,201,JSON.stringify(n.data));assert.equal(n.data.totalCents,3000);assert.equal('checkId' in n.data,false);
 const item=db.prepare("SELECT seat_number,state,unit_price_cents FROM vertice_order_items WHERE origin='NFC'").get() as any;
 assert.equal(item.seat_number,null);assert.equal(item.state,'AWAITING_APPROVAL');assert.equal(item.unit_price_cents,1500);
 assert.equal((db.prepare("SELECT min(unit_price_cents) AS p FROM vertice_order_items").get() as any).p,1299);
 const bctx=await call(pStaff('b')+'/context',staff('b'));
 assert.equal((await call(pStaff('b')+'/rounds',staff('b'),cmd('cross-product',0,2),bctx.data.csrfToken)).status,409);
 assert.equal(count('vertice_checks'),1);
 db.exec("UPDATE vertice_menu_products SET availability='SOLD_OUT' WHERE restaurant_id='rst_a'");
 assert.equal((await call(pStaff('a')+'/rounds',staff('a'),cmd('sold-out',3,2),csrf)).data.error.code,'PRODUCT_UNAVAILABLE');
 assert.throws(()=>db.exec("UPDATE vertice_order_items SET unit_price_cents=1"),/VERTICE_ITEM_SNAPSHOT_IMMUTABLE/);
 db.prepare("INSERT INTO service_requests(id,restaurant_id,table_session_id,type,retention_month,created_at) VALUES('req_a','rst_a','occ_a','BILL','2026-12',?)").run(at);
 const bill=await call('/api/v1/restaurant/requests/req_a/complete','tooru_rest=portal-token-a',{});
 assert.equal(bill.status,409);assert.equal(bill.data.error.code,'VERTICE_CHECK_OPEN');
 assert.equal((db.prepare("SELECT closed_at FROM table_sessions WHERE id='occ_a'").get() as any).closed_at,null);
 assert.equal((db.prepare("SELECT status FROM service_requests WHERE id='req_a'").get() as any).status,'PENDING');
 db.exec("UPDATE vertice_restaurant_modules SET orders_enabled=0 WHERE restaurant_id='rst_a'");
 assert.throws(()=>db.prepare("UPDATE table_sessions SET closed_at=? WHERE id='occ_a'").run(at),/VERTICE_CHECK_OPEN/);
 assert.equal(count('vertice_check_rounds'),3);assert.equal(count('vertice_order_items'),3);
 await Promise.all(waits);assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
});

test('P3: configuração exige gerente com MFA e versão; bootstrap não mistura restaurantes',async()=>{
 db.exec("UPDATE vertice_restaurant_modules SET orders_enabled=1 WHERE restaurant_id='rst_a'");
 db.exec("UPDATE vertice_staff_members SET role='MANAGER' WHERE id='vst_a'");
 const path='/api/v1/vertice/orders/settings',csrf=sha('vertice-csrf:v1:staff-session:staff-token-a');
 assert.equal((await call(path,staff('b'))).status,403);
 assert.equal((await call(path,staff('a'))).status,403);
 db.prepare("UPDATE vertice_staff_sessions SET mfa_verified_at=? WHERE id='vss_a'").run(at);
 const before=await call(path,staff('a'));assert.equal(before.status,200);assert.equal(before.data.revision,1);
 const change={revision:1,orderMode:'NFC',nfcNeedsApproval:false};
 assert.equal((await call(path,staff('a'),change,null,'PATCH')).status,403);
 const updated=await call(path,staff('a'),change,csrf,'PATCH');assert.equal(updated.status,200,JSON.stringify(updated.data));assert.equal(updated.data.revision,2);
 assert.equal((await call(path,staff('a'),change,csrf,'PATCH')).status,409);
 assert.equal((await call('/api/v1/vertice/orders/bootstrap',staff('a'))).status,403);
 const back=await call(path,staff('a'),{...change,orderMode:'BOTH',revision:2},csrf,'PATCH');assert.equal(back.status,200);
 const boot=await call('/api/v1/vertice/orders/bootstrap',staff('a'));assert.equal(boot.status,200);assert.deepEqual(boot.data.tables.map((t:any)=>t.id),['tbl_a']);assert.deepEqual(boot.data.products,[]);
 assert.equal((db.prepare("SELECT order_mode FROM vertice_order_settings WHERE restaurant_id='rst_b'").get() as any).order_mode,'BOTH');
 assert.equal((db.prepare("SELECT count(*) AS n FROM vertice_staff_audit WHERE action='ORDER_SETTINGS_CHANGED'").get() as any).n,2);
 await Promise.all(waits);assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
});

test('P3: aprovação NFC e cancelamento em preparo são atômicos, auditados e idempotentes',async()=>{
 const csrf=sha('vertice-csrf:v1:staff-session:staff-token-a'),base='/api/v1/vertice/orders';
 const queue=await call(base+'/actions/queue',staff('a'));
 assert.equal(queue.status,200);assert.equal(queue.data.pendingRounds.length,1);
 assert.equal(queue.data.pendingRounds[0].items[0].quantity,2);
 assert.equal(queue.data.cancellableItems.length,3);
 const round=queue.data.pendingRounds[0],approve={idempotencyKey:'approve-000000000001',expectedRevision:round.expectedRevision};
 const approvePath=base+'/rounds/'+round.id+'/approve';
 const csrfB=sha('vertice-csrf:v1:staff-session:staff-token-b');
 assert.equal((await call(approvePath,staff('b'),approve,csrfB)).status,409);
 assert.equal((await call(approvePath,staff('a'),approve,null)).status,403);
 const a=await call(approvePath,staff('a'),approve,csrf);assert.equal(a.status,201,JSON.stringify(a.data));
 const duplicate=await call(approvePath,staff('a'),approve,csrf);assert.equal(duplicate.status,200);assert.equal(duplicate.data.eventId,a.data.eventId);
 const updated=await call(base+'/actions/queue',staff('a'));assert.equal(updated.data.pendingRounds.length,0);
 const item=updated.data.cancellableItems[0];
 db.prepare("UPDATE vertice_order_items SET state='IN_PREPARATION' WHERE id=?").run(item.id);
 const cancelPath=base+'/items/'+item.id+'/cancel';
 const cancel={idempotencyKey:'cancel-0000000000001',expectedRevision:item.expectedRevision,reason:'Solicitação do cliente'};
 assert.equal((await call(cancelPath,staff('a'),{...cancel,reason:''},csrf)).status,422);
 const snapshots=db.prepare('SELECT id,unit_price_cents,quantity FROM vertice_order_items ORDER BY id').all();
 const pair=await Promise.all([call(cancelPath,staff('a'),cancel,csrf),call(cancelPath,staff('a'),{...cancel,idempotencyKey:'cancel-0000000000002'},csrf)]);
 assert.deepEqual(pair.map(r=>r.status).sort(),[201,409]);
 const won=pair[0].status===201?cancel:{...cancel,idempotencyKey:'cancel-0000000000002'};
 assert.equal((await call(cancelPath,staff('a'),won,csrf)).status,200);
 assert.equal((db.prepare('SELECT state FROM vertice_order_items WHERE id=?').get(item.id) as any).state,'CANCELLED');
 assert.deepEqual(db.prepare('SELECT id,unit_price_cents,quantity FROM vertice_order_items ORDER BY id').all(),snapshots);
 assert.equal(count('vertice_order_events'),2);
 assert.equal((db.prepare("SELECT from_state FROM vertice_order_events WHERE event_type='ITEM_CANCELLED'").get() as any).from_state,'IN_PREPARATION');
 assert.throws(()=>db.exec("UPDATE vertice_order_events SET reason='changed'"),/VERTICE_ORDER_EVENT_IMMUTABLE/);
 assert.equal((await call(base+'/actions/queue',staff('b'))).data.cancellableItems.length,0);
 await Promise.all(waits);assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
});
