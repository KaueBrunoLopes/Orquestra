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
const pdvArchiveBuild=await build({entryPoints:[decodeURIComponent(new URL('../src/domain/verticePdvShiftArchive.ts',import.meta.url).pathname).replace(/^\/([A-Za-z]:)/,'$1')],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
const {archiveOldShift,closedShiftDetail}=await import('data:text/javascript;base64,'+Buffer.from(pdvArchiveBuild.outputFiles[0].text).toString('base64'));
const objects=new Map<string,Uint8Array>();
const bucket={get:async(key:string)=>{const v=objects.get(key);return v?{size:v.length,arrayBuffer:async()=>v.slice().buffer}:null;},put:async(key:string,value:Uint8Array)=>{if(!objects.has(key))objects.set(key,value.slice());return null;}};

const worker=(await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'))).default;
const origin='https://orquestra-homolog.test',at=new Date().toISOString(),later=new Date(Date.now()+86400_000).toISOString();
const env={DB,APP_ORIGIN:origin,ENVIRONMENT:'homologation',STAFF_PIN_PEPPER:'synthetic-fixture-only-not-a-real-secret',STAFF_MFA_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64url'),ROOMS:{idFromName:(s:string)=>s,get:()=>({fetch:async()=>new Response('ok')})}};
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
 db.prepare("INSERT INTO vertice_staff_members(id,restaurant_id,display_name,role,pin_hash,pin_salt,created_at,updated_at) VALUES(?,?,?,'CASHIER',?,?,?,?)").run('vst_'+t,rid,'Garçom '+t,'x'.repeat(64),'y'.repeat(24),at,at);
 db.prepare('INSERT INTO vertice_staff_devices(id,restaurant_id,device_token_digest,label,authorized_at) VALUES(?,?,?,?,?)').run('vsd_'+t,rid,sha('device-token-'+t),'Aparelho',at);
 db.prepare('INSERT INTO vertice_staff_sessions(id,restaurant_id,staff_id,device_id,token_digest,created_at,expires_at) VALUES(?,?,?,?,?,?,?)').run('vss_'+t,rid,'vst_'+t,'vsd_'+t,sha('staff-token-'+t),at,later);
}
db.prepare("INSERT INTO vertice_menu_categories(id,restaurant_id,name,created_at,updated_at) VALUES(?,'rst_a','Pratos',?,?)").run(cid,at,at);
db.prepare("INSERT INTO vertice_menu_products(id,restaurant_id,category_id,name,price_cents,created_at,updated_at) VALUES(?,'rst_a',?,'Prato do dia',1299,?,?)").run(pid,cid,at,at);
const staff=(t:string)=>`tooru_staff=staff-token-${t}; tooru_vdev=device-token-${t}`;
const guest=(t:string)=>'tooru_client=guest-token-'+t;
const pStaff=(t:string)=>'/api/v1/vertice/orders/tables/tbl_'+t;
const pGuest=(t:string)=>'/api/v1/public/tags/'+tag(t)+'/vertice/orders';
async function call(path:string,cookie:string,body?:unknown,csrf?:string|null,method?:string,staffCsrf?:string){
 const headers:Record<string,string>={cookie,'cf-connecting-ip':'198.51.100.7'};
 if(body!==undefined){headers.origin=origin;headers['content-type']='application/json';if(csrf)headers['x-csrf-token']=csrf;if(staffCsrf)headers['x-staff-csrf-token']=staffCsrf;}
 const res=await worker.fetch(new Request(origin+path,{method:method??(body===undefined?'GET':'POST'),headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx);
 const value=await res.text();return {status:res.status,data:value?JSON.parse(value):null};
}
const cmd=(key:string,version:number,productRevision=1,seatNumber:number|null=1)=>({idempotencyKey:key.padEnd(24,'0'),expectedVersion:version,items:[{productId:pid,productRevision,quantity:2,seatNumber,note:'Sem cebola'}]});
const count=(table:string)=>Number((db.prepare('SELECT count(*) AS n FROM '+table).get() as any).n);


test('PDV turnos: ativação explícita, isolamento, recebimentos vinculados, movimentos e fechamento',async()=>{
 db.exec("UPDATE vertice_restaurant_modules SET orders_enabled=1,billing_enabled=1");
 db.exec("UPDATE vertice_staff_members SET role='MANAGER' WHERE restaurant_id='rst_a'");
 const base='/api/v1/vertice/finance/shifts',me=await call('/api/v1/vertice/staff/me',staff('a')),csrf=me.data.csrfToken;
 assert.equal(me.status,200,JSON.stringify(me.data));
 const get=()=>call(base,staff('a'));
 const cmd=(action:string,body:object,key:string)=>call(base+'/'+action,staff('a'),{...body,idempotencyKey:key.padEnd(24,'0')},csrf);
 const initial=await get();assert.equal(initial.status,200);assert.equal(initial.data.enabled,false);
 const activate={enabled:true,expectedRevision:0};
 assert.equal((await cmd('configure',activate,'enable')).status,200);
 assert.equal((await cmd('configure',activate,'enable')).data.reused,true);
 const open={registerLabel:'01',openingCents:5000};
 const opened=await cmd('open',open,'open');assert.equal(opened.status,200,JSON.stringify(opened.data));
 assert.equal((await cmd('open',open,'open')).data.reused,true);
 assert.equal((await cmd('open',open,'duplicate')).status,409);
 let snapshot=(await get()).data.shift;
 assert.equal(snapshot.openingCents,5000);assert.equal(snapshot.revision,1);
 const shift=snapshot.id;
 const move={shiftId:shift,expectedRevision:1,kind:'SUPPLY',amountCents:2000,reason:'Troco'};
 assert.equal((await cmd('movement',move,'supply')).status,200);
 assert.equal((await cmd('movement',move,'supply')).data.reused,true);
 snapshot=(await get()).data.shift;assert.equal(snapshot.expectedCents,7000);assert.equal(snapshot.revision,2);
 assert.equal((await cmd('movement',{...move,expectedRevision:2,kind:'WITHDRAWAL',amountCents:8000},'too-much')).status,409);
 assert.equal((await cmd('movement',{...move,expectedRevision:2,kind:'WITHDRAWAL',amountCents:1000},'withdraw')).status,200);
 const check='vck_aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',round='vrd_aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',item='voi_aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
 db.prepare("INSERT INTO vertice_checks(id,restaurant_id,table_session_id,revision,opened_at) VALUES(?,'rst_a','occ_a',1,?)").run(check,at);
 db.prepare("INSERT INTO vertice_check_rounds(id,restaurant_id,check_id,origin,actor_ref,idempotency_key,fingerprint,result_revision,item_count,total_cents,created_at) VALUES(?,'rst_a',?,'WAITER','vst_a',?,?,1,1,2598,?)").run(round,check,'k'.repeat(24),'f'.repeat(64),at);
 db.prepare("INSERT INTO vertice_order_items(id,restaurant_id,round_id,current_check_id,product_id,product_revision,product_name,unit_price_cents,quantity,origin,state,created_at) VALUES(?,'rst_a',?,?,?,1,'Prato histórico',1299,2,'WAITER','READY',?)").run(item,round,check,pid,at);
 const payment=await call('/api/v1/vertice/finance/checks/'+check+'/entries',staff('a'),{kind:'PAYMENT',paymentMethod:'CASH',seatNumber:null,amountCents:1000,reason:'Recebimento',expectedRevision:1,idempotencyKey:'p'.repeat(24)},csrf);
 assert.equal(payment.status,201,JSON.stringify(payment.data));
 snapshot=(await get()).data.shift;assert.equal(snapshot.cashReceivedCents,1000);assert.equal(snapshot.expectedCents,7000);assert.equal(snapshot.revision,4);
 assert.equal(count('vertice_cash_receipts'),1);
 assert.equal((await cmd('configure',{enabled:false,expectedRevision:1},'disable')).status,409);
 assert.equal((await cmd('close',{shiftId:shift,expectedRevision:4,countedCents:6900,reason:''},'bad-close')).status,409);
 const close={shiftId:shift,expectedRevision:4,countedCents:6900,reason:'Diferença conferida'};
 assert.equal((await cmd('close',close,'close')).status,200);
 assert.equal((await cmd('close',close,'close')).status,200);
 const after=await get();assert.equal(after.data.shift,null);assert.equal(after.data.last.differenceCents,-100);
 assert.equal(db.prepare("SELECT closed_at FROM table_sessions WHERE id='occ_a'").get()?.closed_at,null);
 const blocked=await call('/api/v1/vertice/finance/checks/'+check+'/entries',staff('a'),{kind:'PAYMENT',paymentMethod:'CASH',seatNumber:null,amountCents:100,reason:'Recebimento',expectedRevision:2,idempotencyKey:'z'.repeat(24)},csrf);
 assert.equal(blocked.status,409);assert.equal(blocked.data.error.code,'CASH_SHIFT_REQUIRED');assert.equal(count('vertice_cash_receipts'),1);
 const other=await call(base,staff('b'));assert.equal(other.data.enabled,false);assert.equal(other.data.shift,null);
 const meB=await call('/api/v1/vertice/staff/me',staff('b'));
 assert.equal((await call(base+'/configure',staff('b'),{enabled:true,expectedRevision:0,idempotencyKey:'b'.repeat(24)},meB.data.csrfToken)).status,403);
 const old=await closedShiftDetail(DB,undefined,'rst_a',shift,'vst_a',false);
 assert.equal(old.head.expectedCents,7000);assert.equal(old.head.countedCents,6900);
 assert.equal(old.movements.length,2);assert.equal(old.receipts.length,1);
 assert.equal(await closedShiftDetail(DB,bucket,'rst_b',shift,'vst_b',true),null);
 assert.equal(await closedShiftDetail(DB,bucket,'rst_a',shift,'vst_other',false),null);
 const future=new Date(Date.now()+100*86400_000).toISOString();
 assert.equal((await archiveOldShift(DB,bucket,at)).published,0);
 const fault={...bucket,get:async()=>null};
 await assert.rejects(archiveOldShift(DB,fault,future),/SHIFT_ARCHIVE_MISSING/);
 assert.equal(count('vertice_pdv_shift_archives'),0);
 assert.equal((await archiveOldShift(DB,bucket,future)).published,1);
 assert.equal((await archiveOldShift(DB,bucket,future)).published,0);
 const restored=await closedShiftDetail(DB,bucket,'rst_a',shift,'vst_a',false);
 assert.equal(restored.archived,true);assert.deepEqual(restored.head,old.head);assert.deepEqual(restored.movements,old.movements);assert.deepEqual(restored.receipts,old.receipts);
 const objectKey=(db.prepare('SELECT object_key FROM vertice_pdv_shift_archives').get() as any).object_key;
 const saved=objects.get(objectKey)!.slice();objects.get(objectKey)![10]^=1;
 await assert.rejects(closedShiftDetail(DB,bucket,'rst_a',shift,'vst_a',false),/ARCHIVE_VERIFY/);objects.set(objectKey,saved);
 assert.equal(count('vertice_cash_movements'),2);assert.equal(count('vertice_cash_receipts'),1);
 assert.throws(()=>db.exec('DELETE FROM vertice_cash_movements'),/VERTICE_CASH_IMMUTABLE/);
 await Promise.all(waits);
});
