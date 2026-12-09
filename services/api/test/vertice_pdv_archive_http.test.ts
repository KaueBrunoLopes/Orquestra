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
const objects=new Map<string,Uint8Array>();
const bucket={get:async(key:string)=>{const v=objects.get(key);return v?{size:v.length,arrayBuffer:async()=>v.slice().buffer}:null;},put:async(key:string,value:Uint8Array)=>{if(!objects.has(key))objects.set(key,value.slice());return null;}};
const env={PDV_ARCHIVE:bucket,PDV_ARCHIVE_ENABLED:'1',DB,APP_ORIGIN:origin,ENVIRONMENT:'homologation',STAFF_PIN_PEPPER:'synthetic-fixture-only-not-a-real-secret',STAFF_MFA_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64url'),ROOMS:{idFromName:(s:string)=>s,get:()=>({fetch:async()=>new Response('ok')})}};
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



const archiveBuild=await build({entryPoints:[decodeURIComponent(new URL('../src/domain/verticePdvArchive.ts',import.meta.url).pathname).replace(/^\/([A-Za-z]:)/,'$1')],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
const summaryBuild=await build({entryPoints:[decodeURIComponent(new URL('../src/domain/verticeCashHistory.ts',import.meta.url).pathname).replace(/^\/([A-Za-z]:)/,'$1')],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
const {dailyCashSummary,materializeDailySummary}=await import('data:text/javascript;base64,'+Buffer.from(summaryBuild.outputFiles[0].text).toString('base64'));
const {archiveOldSales,archivedReceipt}=await import('data:text/javascript;base64,'+Buffer.from(archiveBuild.outputFiles[0].text).toString('base64'));
test('PDV arquivo privado: publicação após verificação, isolamento, replay, segunda via e origem intacta',async()=>{
 db.exec("UPDATE vertice_restaurant_modules SET orders_enabled=1,billing_enabled=1");
 const check='vck_aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',round='vrd_aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',item='voi_aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
 db.prepare("INSERT INTO vertice_checks(id,restaurant_id,table_session_id,revision,opened_at) VALUES(?,'rst_a','occ_a',1,?)").run(check,at);
 db.prepare("INSERT INTO vertice_check_rounds(id,restaurant_id,check_id,origin,actor_ref,idempotency_key,fingerprint,result_revision,item_count,total_cents,created_at) VALUES(?,'rst_a',?,'WAITER','vst_a',?,?,1,1,2598,?)").run(round,check,'k'.repeat(24),'f'.repeat(64),at);
 db.prepare("INSERT INTO vertice_order_items(id,restaurant_id,round_id,current_check_id,product_id,product_revision,product_name,unit_price_cents,quantity,origin,state,created_at) VALUES(?,'rst_a',?,?,?,1,'Prato histórico',1299,2,'WAITER','READY',?)").run(item,round,check,pid,at);
 const base='/api/v1/vertice/finance/',me=await call('/api/v1/vertice/staff/me',staff('a')),csrf=me.data.csrfToken;
 const cachedBefore=await dailyCashSummary(DB,'rst_a',null,at,true);
 db.prepare("INSERT INTO vertice_pdv_daily_summary(restaurant_id,local_day,timezone,start_at,end_at,summary_json,version,verified_at) VALUES('rst_a',?,?,?,?,?,1,?)").run(cachedBefore.from,cachedBefore.timezone,cachedBefore.start,cachedBefore.end,JSON.stringify(cachedBefore),at);
 db.prepare("INSERT INTO vertice_pdv_daily_summary(restaurant_id,local_day,timezone,start_at,end_at,summary_json,version,verified_at) VALUES('rst_b',?,?,?,?,?,1,?)").run(cachedBefore.from,cachedBefore.timezone,cachedBefore.start,cachedBefore.end,JSON.stringify(cachedBefore),at);
 const pay=await call(base+'checks/'+check+'/entries',staff('a'),{kind:'PAYMENT',paymentMethod:'PIX',amountCents:2598,reason:'Pago',expectedRevision:1,idempotencyKey:'p'.repeat(24),closeParticipants:1},csrf);
 assert.equal(pay.status,201,JSON.stringify(pay.data));
 assert.equal(db.prepare("SELECT valid FROM vertice_pdv_daily_summary WHERE restaurant_id='rst_a'").get()?.valid,0);
 assert.equal(db.prepare("SELECT valid FROM vertice_pdv_daily_summary WHERE restaurant_id='rst_b'").get()?.valid,1);
 const original=(await call(base+'documents/receipt/'+check,staff('a'))).data;
 assert.equal(original.paidCents,2598);assert.equal(original.balanceCents,0);assert.ok(original.closedAt);
 const future=new Date(Date.now()+100*86400_000).toISOString(),before=count('vertice_financial_entries');
 assert.equal((await archiveOldSales(DB,bucket,at)).published,0);
 const faulty={get:async()=>null,put:bucket.put};
 await assert.rejects(archiveOldSales(DB,faulty,future),/ARCHIVE_MISSING/);
 assert.equal(count('vertice_pdv_archive_checks'),0);assert.equal(count('vertice_financial_entries'),before);
 const local=(await dailyCashSummary(DB,'rst_a',null,at,true)).from;
 const live=await dailyCashSummary(DB,'rst_a',local,future,true);
 assert.equal(live.netSalesCents,2598);assert.equal(live.netReceivedCents,2598);
 assert.deepEqual(await dailyCashSummary(DB,'rst_a',local,future),live,'Invalidated cache must not be served');
 for(let i=0;i<3;i++)await materializeDailySummary(DB,future);
 assert.ok(count('vertice_pdv_daily_summary')>0);
 assert.equal(db.prepare("SELECT valid FROM vertice_pdv_daily_summary WHERE restaurant_id='rst_a' AND local_day=?").get(local)?.valid,1);
 assert.deepEqual(await dailyCashSummary(DB,'rst_a',local,future),live);
 assert.equal((await dailyCashSummary(DB,'rst_b',local,future)).netReceivedCents,0);
 assert.equal((await materializeDailySummary(DB,future)).published,0);
 const published=await archiveOldSales(DB,bucket,future);assert.equal(published.published,1);assert.ok(published.gzipBytes<published.plainBytes);
 assert.equal(count('vertice_pdv_archive_checks'),1);assert.equal(count('vertice_pdv_archives'),1);
 assert.equal((await archiveOldSales(DB,bucket,future)).published,0);
 assert.equal(await archivedReceipt(DB,bucket,'rst_b',check,at),null);
 assert.equal((await call(base+'documents/receipt/'+check,staff('b'))).status,404);
 const restored=(await call(base+'documents/receipt/'+check,staff('a'))).data;
 const stable=(x:any)=>({...x,generatedAt:''});
 assert.deepEqual(stable(restored),stable(original));
 assert.equal(count('vertice_financial_entries'),before);
 assert.equal(count('vertice_order_items'),1);
 const key=(db.prepare("SELECT object_key FROM vertice_pdv_archives WHERE restaurant_id='rst_a'").get() as any).object_key;
 const saved=objects.get(key)!.slice();objects.get(key)![10]^=1;
 assert.equal((await call(base+'documents/receipt/'+check,staff('a'))).status,503);
 objects.set(key,saved);
 assert.equal((await call(base+'documents/receipt/'+check,staff('a'))).status,200);
 assert.throws(()=>db.exec('DELETE FROM vertice_pdv_archive_checks'),/VERTICE_ARCHIVE_IMMUTABLE/);
 assert.equal(db.prepare('PRAGMA integrity_check').get()?.integrity_check,'ok');
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 await Promise.all(waits);
});
