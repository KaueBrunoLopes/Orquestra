/** P3 — Worker real sobre SQLite descartável, sem acesso à Cloudflare. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,pbkdf2Sync} from 'node:crypto';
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


test('PDV ajustes: taxa após desconto, centavos, compensação, revisão e proteção de pagamento',async()=>{
 db.exec("UPDATE vertice_restaurant_modules SET orders_enabled=1,billing_enabled=1");
 const check='vck_aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',round='vrd_aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
 db.prepare("INSERT INTO vertice_checks(id,restaurant_id,table_session_id,revision,opened_at) VALUES(?,'rst_a','occ_a',1,?)").run(check,at);
 db.prepare("INSERT INTO vertice_check_rounds(id,restaurant_id,check_id,origin,actor_ref,idempotency_key,fingerprint,result_revision,item_count,total_cents,created_at) VALUES(?,'rst_a',?,'WAITER','vst_a',?,?,1,2,2598,?)").run(round,check,'k'.repeat(24),'f'.repeat(64),at);
 for(const [suffix,seat] of [['a',1],['b',2]])db.prepare("INSERT INTO vertice_order_items(id,restaurant_id,round_id,current_check_id,product_id,product_revision,product_name,unit_price_cents,quantity,origin,state,seat_number,created_at) VALUES(?,'rst_a',?,?,?,1,'Prato histórico',1299,1,'WAITER','READY',?,?)").run('voi_'+suffix,round,check,pid,seat,at);
 const base='/api/v1/vertice/finance/',me=await call('/api/v1/vertice/staff/me',staff('a')),csrf=me.data.csrfToken,path=base+'adjustments/'+check;
 assert.equal((await call(path,staff('b'))).status,404);
 const get=()=>call(path,staff('a'));
 const set=(body:object,key:string)=>call(path,staff('a'),{...body,idempotencyKey:key.padEnd(24,'0')},csrf);
 const initial=(await get()).data;assert.equal(initial.baseCents,2598);assert.equal(initial.defaultFeeBp,1000);
 assert.equal((await call(base+'preferences',staff('a'))).status,403);
 db.exec("UPDATE vertice_staff_members SET role='MANAGER' WHERE restaurant_id='rst_a'");
 const pref={serviceFeeBp:1250,expectedRevision:0,idempotencyKey:'pref'.padEnd(24,'0')};
 assert.equal((await call(base+'preferences',staff('a'),pref,csrf)).status,200);
 assert.equal((await call(base+'preferences',staff('a'),pref,csrf)).data.revision,1);
 assert.equal((await get()).data.defaultFeeBp,1250);
 assert.equal((await get()).data.feeBp,0);
 assert.equal((await get()).data.feeCents,0);
 const change={expectedRevision:1,discountType:'PERCENT',discountValue:1000,feeBp:1000,reason:'Conferido'};
 const first=await set(change,'first');assert.equal(first.status,200,JSON.stringify(first.data));assert.equal((await set(change,'first')).data.reused,true);
 const bill=await call(base+'checks/'+check,staff('a'));assert.equal(bill.data.grossCents,2598);assert.equal(bill.data.adjustmentsCents,260);assert.equal(bill.data.serviceFeeCents,234);assert.equal(bill.data.balanceCents,2572);
 assert.equal(bill.data.seats.reduce((n:any,s:any)=>n+s.consumptionCents,0),2572);
 assert.equal((await call(base+'documents/prebill/'+check,staff('a'))).data.balanceCents,2572);
 assert.equal((await set({...change,expectedRevision:2,discountType:'FIXED',discountValue:9999},'too-large')).status,422);
 const entry={kind:'ITEM_DISCOUNT',itemId:'voi_a',amountCents:100,reason:'Item',expectedRevision:2,idempotencyKey:'i'.repeat(24)};
 const discounted=await call(base+'checks/'+check+'/entries',staff('a'),entry,csrf);assert.equal(discounted.status,201,JSON.stringify(discounted.data));
 const stale=await get();assert.equal(stale.data.stale,true);assert.equal(stale.data.previousBaseCents,2598);assert.equal(stale.data.baseCents,2498);
 assert.equal((await call(base+'checks/'+check,staff('a'))).data.adjustmentStale,1);
 const pay={kind:'PAYMENT',paymentMethod:'PIX',seatNumber:null,amountCents:100,reason:'Pago',expectedRevision:3,idempotencyKey:'p'.repeat(24)};
 const denied=await call(base+'checks/'+check+'/entries',staff('a'),pay,csrf);assert.equal(denied.status,409);assert.equal(denied.data.error.code,'ADJUSTMENT_STALE');
 const removal=await set({expectedRevision:3,discountType:'NONE',discountValue:0,feeBp:0,reason:'Retirados'},'remove');assert.equal(removal.status,200,JSON.stringify(removal.data));
 const final=await call(base+'checks/'+check,staff('a'));assert.equal(final.data.balanceCents,2498);assert.equal(final.data.adjustmentStale,0);assert.equal(final.data.serviceFeeCents,0);assert.equal(final.data.generalDiscountCents,0);
 assert.equal(count('vertice_bill_adjustments'),2);
 // Excedente por cadeira, mesmo que o total da conta ainda tenha saldo.
 const seatPayment={...pay,expectedRevision:4,amountCents:1199,seatNumber:1,idempotencyKey:'seatpayment'.padEnd(24,'0')};
 const paidSeat=await call(base+'checks/'+check+'/entries',staff('a'),seatPayment,csrf);assert.equal(paidSeat.status,201,JSON.stringify(paidSeat.data));
 const proposal={expectedRevision:5,discountType:'PERCENT',discountValue:1000,feeBp:0,reason:'Revisar desconto'};
 const blocked=await set(proposal,'seat-excess');assert.equal(blocked.status,409);assert.equal(blocked.data.error.code,'ADJUSTMENT_PAID');
 const before=await get();assert.equal(before.data.paidCents,1199);assert.equal(before.data.seatPaid.find((s:any)=>s.seatNumber===1).paidCents,1199);assert.equal(before.data.reversiblePayments[0].remainingCents,1199);
 const reversal={kind:'PAYMENT_REVERSAL',relatedEntryId:paidSeat.data.entryId,amountCents:120,reason:'Devolução confirmada',expectedRevision:5,idempotencyKey:'partial-reversal'.padEnd(24,'0')};
 const rev=await call(base+'checks/'+check+'/entries',staff('a'),reversal,csrf);assert.equal(rev.status,201,JSON.stringify(rev.data));assert.equal((await call(base+'checks/'+check+'/entries',staff('a'),reversal,csrf)).data.reused,true);
 const after=await get();assert.equal(after.data.paidCents,1079);assert.equal(after.data.reversiblePayments[0].remainingCents,1079);
 assert.equal((await set({...proposal,expectedRevision:6},'seat-fixed')).status,200);
 const reconciled=await call(base+'checks/'+check,staff('a'));assert.equal(reconciled.data.adjustmentStale,0);assert.equal(reconciled.data.paidCents,1079);assert.equal(reconciled.data.balanceCents,1169);
 // Excedente global: ajuste de 100% deve ser recusado enquanto há dinheiro recebido.
 const fullDiscount={expectedRevision:7,discountType:'PERCENT',discountValue:10000,feeBp:0,reason:'Revisar total'};
 assert.equal((await set(fullDiscount,'global-blocked')).data.error.code,'ADJUSTMENT_PAID');
 const rest={...reversal,amountCents:1079,expectedRevision:7,idempotencyKey:'rest-reversal'.padEnd(24,'0')};
 assert.equal((await call(base+'checks/'+check+'/entries',staff('a'),rest,csrf)).status,201);
 assert.equal((await set({...fullDiscount,expectedRevision:8},'global-fixed')).status,200);
 const zero=await call(base+'checks/'+check,staff('a'));assert.equal(zero.data.paidCents,0);assert.equal(zero.data.balanceCents,0);
 assert.equal((await get()).data.reversiblePayments.length,0);
 assert.throws(()=>db.exec('DELETE FROM vertice_bill_adjustments'),/VERTICE_FINANCIAL_IMMUTABLE/);
 // Comanda com desconto desatualizado, produção pendente e saldo positivo.
 const extraItem='voi_c';db.prepare("INSERT INTO vertice_order_items(id,restaurant_id,round_id,current_check_id,product_id,product_revision,product_name,unit_price_cents,quantity,origin,state,seat_number,created_at) VALUES(?,'rst_a',?,?,?,1,'Prato novo',1299,1,'WAITER','RECEIVED',NULL,?)").run(extraItem,round,check,pid,at);
 db.exec("UPDATE vertice_checks SET revision=revision+1 WHERE id='"+check+"'");
 const pendingBill=(await call(base+'checks/'+check,staff('a'))).data;assert.equal(pendingBill.adjustmentStale,1);assert.equal(pendingBill.balanceCents,1299);
 assert.throws(()=>db.exec("UPDATE table_sessions SET closed_at='"+at+"' WHERE id='occ_a'"),/VERTICE_CHECK_OPEN/);
 const mgr='vst_aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',other='vst_bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb',pin='123456',salt=Buffer.alloc(16,3);
 const hash='pbkdf2-sha256:100000:'+salt.toString('base64url')+':'+pbkdf2Sync(pin+':'+env.STAFF_PIN_PEPPER,salt,100000,32,'sha256').toString('base64url');
 for(const [id,rid] of [[mgr,'rst_a'],[other,'rst_b']])db.prepare("INSERT INTO vertice_staff_members(id,restaurant_id,display_name,role,pin_hash,pin_salt,created_at,updated_at) VALUES(?,?,'Gerente teste','MANAGER',?,?,?,?)").run(id,rid,hash,salt.toString('base64url'),at,at);
 const releasePath='/api/v1/vertice/manager-release',body={occupancyId:'occ_a',managerId:mgr,pin,reason:'Atendimento encerrado',idempotencyKey:'exception-release'.padEnd(24,'0')};
 assert.equal((await call(releasePath+'/managers',staff('a'))).data.managers.some((m:any)=>m.id===other),false);
 assert.equal((await call(releasePath,staff('a'),{...body,pin:'654321'},csrf)).status,401);
 assert.equal((await call(releasePath,staff('a'),{...body,managerId:other},csrf)).status,401);
 assert.equal((await call(releasePath,staff('b'),body,csrf)).status,403); // csrf tied to original staff
 assert.equal((await call(releasePath,staff('a'),body)).status,403);
 const entriesBefore=count('vertice_financial_entries'),closuresBefore=count('vertice_financial_closures');
 const freed=await call(releasePath,staff('a'),body,csrf);assert.equal(freed.status,200,JSON.stringify(freed.data));assert.equal(freed.data.released,1);
 assert.equal((await call(releasePath,staff('a'),body,csrf)).data.reused,true);
 assert.equal(count('vertice_financial_entries'),entriesBefore);assert.equal(count('vertice_financial_closures'),closuresBefore);
 const old=(await call(base+'checks/'+check,staff('a'))).data;assert.ok(old.closedAt);assert.equal(old.balanceCents,1299);assert.equal(old.managerRelease.pendingItems,1);assert.equal(old.managerRelease.adjustmentStale,1);assert.equal(old.closure,null);
 assert.equal((db.prepare("SELECT close_reason FROM table_sessions WHERE id='occ_a'").get() as any).close_reason,'TABLE_MANAGER_RELEASED');
 assert.ok((db.prepare("SELECT revoked_at FROM client_sessions WHERE id='guest_a'").get() as any).revoked_at);
 assert.equal((await call(base+'queue',staff('a'))).data.checks.some((c:any)=>c.id===check),false);
 assert.equal((await call(releasePath+'/history',staff('a'))).data.records[0].balanceCents,1299);
 assert.equal((await call(releasePath+'/history',staff('b'))).data.records.length,0);
 assert.throws(()=>db.exec('DELETE FROM vertice_manager_releases'),/VERTICE_FINANCIAL_IMMUTABLE/);
 // Liberação coletiva pelo portal: não confunde ocupações antigas com novas nem outros tenants.
 db.prepare("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES('occ_new_a','rst_a','tbl_a',?)").run(at);
 db.prepare("INSERT INTO tables(id,restaurant_id,label,created_at) VALUES('tbl_extra','rst_a','02',?)").run(at);
 db.prepare("INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES('occ_extra','rst_a','tbl_extra',?)").run(at);
 const portal='/api/v1/restaurant/tables/manager-release',cookie='tooru_rest=portal-token-a',bulk={occupancyIds:['occ_new_a','occ_extra'],reason:'Encerramento geral',confirmation:'RELEASE_WITHOUT_SETTLEMENT',idempotencyKey:'bulk-release'.padEnd(24,'0')};
 const deniedBulk=await call(portal,cookie,{...bulk,occupancyIds:['occ_new_a','occ_b']});assert.equal(deniedBulk.status,409);assert.equal((db.prepare("SELECT closed_at FROM table_sessions WHERE id='occ_new_a'").get() as any).closed_at,null);
 const releasedBulk=await call(portal,cookie,bulk);assert.equal(releasedBulk.status,200,JSON.stringify(releasedBulk.data));assert.equal(releasedBulk.data.released,2);
 assert.equal((db.prepare("SELECT closed_at FROM table_sessions WHERE id='occ_b'").get() as any).closed_at,null);
 assert.equal((await call(portal+'/history',cookie)).data.records.length,3);
 assert.equal(count('vertice_financial_entries'),entriesBefore);assert.equal(count('vertice_financial_closures'),closuresBefore);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 await Promise.all(waits);
});
