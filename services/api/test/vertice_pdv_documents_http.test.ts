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

test('PDV documentos: snapshot, preço histórico, sem mutação, isolamento, basic e comprovante',async()=>{
 db.exec("UPDATE vertice_restaurant_modules SET orders_enabled=1,billing_enabled=1");
 const check='vck_aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',round='vrd_aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',item='voi_aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
 db.prepare("INSERT INTO vertice_checks(id,restaurant_id,table_session_id,revision,opened_at) VALUES(?,'rst_a','occ_a',1,?)").run(check,at);
 db.prepare("INSERT INTO vertice_check_rounds(id,restaurant_id,check_id,origin,actor_ref,idempotency_key,fingerprint,result_revision,item_count,total_cents,created_at) VALUES(?,'rst_a',?,'WAITER','vst_a',?,?,1,1,2598,?)").run(round,check,'k'.repeat(24),'f'.repeat(64),at);
 db.prepare("INSERT INTO vertice_order_items(id,restaurant_id,round_id,current_check_id,product_id,product_revision,product_name,unit_price_cents,quantity,origin,state,created_at) VALUES(?,'rst_a',?,?,?,1,'Prato histórico',1299,2,'WAITER','READY',?)").run(item,round,check,pid,at);
 db.exec("UPDATE vertice_menu_products SET price_cents=9999,revision=2 WHERE restaurant_id='rst_a'");
 const path='/api/v1/vertice/finance/documents/';
 const before=count('vertice_financial_entries');
 const read=await call(path+'prebill/'+check,staff('a'));
 assert.equal(read.status,200,JSON.stringify(read.data));
 assert.equal(read.data.grossCents,2598);assert.equal(read.data.balanceCents,2598);assert.equal(read.data.items[0].unitCents,1299);
 assert.equal(read.data.restaurantName,'Restaurant a');
 assert.equal((await call(path+'prebill/'+check,staff('b'))).status,404);
 assert.equal((await call(path+'prebill/'+check,'')).status,401);
 assert.equal((await call(path+'receipt/'+check,staff('a'))).status,404);
 assert.equal(count('vertice_financial_entries'),before);
 db.prepare("INSERT INTO vertice_financial_entries(id,restaurant_id,check_id,actor_staff_id,kind,amount_cents,payment_method,reason,idempotency_key,fingerprint,result_revision,occurred_at) VALUES('vfe_pdv','rst_a',?,'vst_a','PAYMENT',1000,'PIX','fixture',?,?,2,?)").run(check,'p'.repeat(24),'a'.repeat(64),at);
 db.prepare("UPDATE vertice_checks SET revision=2 WHERE id=?").run(check);
 const receipt=await call(path+'receipt/'+check,staff('a'));
 assert.equal(receipt.status,200);assert.equal(receipt.data.paidCents,1000);assert.equal(receipt.data.balanceCents,1598);assert.equal(receipt.data.payments[0].method,'PIX');
 db.exec("UPDATE vertice_restaurant_modules SET billing_enabled=0 WHERE restaurant_id='rst_a'");
 assert.equal((await call(path+'prebill/'+check,staff('a'))).status,200);
 assert.equal((await call(path+'receipt/'+check,staff('a'))).status,200);
 assert.equal(count('vertice_financial_entries'),before+1);
 // Resumo separa recebimento da venda encerrada, inclusive no caixa simplificado.
 const daily=await call('/api/v1/vertice/finance/daily-summary',staff('a'));
 assert.equal(daily.status,200,JSON.stringify(daily.data));assert.equal(daily.data.netReceivedCents,1000);assert.equal(daily.data.closedCount,0);
 assert.equal((await call('/api/v1/vertice/finance/daily-summary?day=2026-02-30',staff('a'))).status,422);
 const other=await call('/api/v1/vertice/finance/daily-summary',staff('b'));assert.equal(other.data.netReceivedCents,0);
 const history=await call('/api/v1/vertice/finance/history',staff('a'));assert.equal(history.status,200);assert.deepEqual(history.data.checks,[]);
 assert.equal((await call('/api/v1/vertice/finance/history?from=2026-01-01&to=2026-03-01',staff('a'))).status,422);
 db.exec("UPDATE vertice_restaurant_modules SET orders_enabled=0 WHERE restaurant_id='rst_a'");
 assert.equal((await call(path+'prebill/'+check,staff('a'))).status,404);
 assert.equal(db.prepare("SELECT closed_at FROM table_sessions WHERE id='occ_a'").get()?.closed_at,null);
 await Promise.all(waits);
});
