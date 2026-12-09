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



test('PDV balcão: ativação, isolamento de mesas/NFC, catálogo, cozinha, recebimento e reutilização',async()=>{
 db.exec("UPDATE vertice_restaurant_modules SET orders_enabled=1,billing_enabled=1,kds_enabled=1,manual_print_enabled=1");
 db.exec("UPDATE vertice_staff_members SET role='MANAGER' WHERE restaurant_id='rst_a'");
 const base='/api/v1/vertice/finance/',me=await call('/api/v1/vertice/staff/me',staff('a')),csrf=me.data.csrfToken;
 const counter=base+'counter';
 const open=(key:string)=>call(counter+'/open',staff('a'),{idempotencyKey:key.padEnd(24,'0')},csrf);
 assert.equal((await call(counter,staff('a'))).data.enabled,false);
 assert.equal((await open('disabled')).status,409);
 const configure=await call(counter+'/configure',staff('a'),{enabled:true,expectedRevision:0,idempotencyKey:'config'.padEnd(24,'0')},csrf);
 assert.equal(configure.status,200,JSON.stringify(configure.data));
 const a=await open('first');assert.equal(a.status,200,JSON.stringify(a.data));assert.match(a.data.label,/^Balcão /);
 assert.equal((await open('first')).data.checkId,a.data.checkId);
 const path=counter+'/'+a.data.tableId;
 assert.equal((await call(path+'/context',staff('b'))).status,409);
 assert.equal((await call('/api/v1/vertice/orders/tables/'+a.data.tableId+'/context',staff('a'))).status,409);
 const boot=await call('/api/v1/vertice/orders/bootstrap',staff('a'));assert.equal(boot.status,200);assert.equal(boot.data.allTables.some((t:any)=>t.id===a.data.tableId),false);
 const context=await call(path+'/context',staff('a'));assert.equal(context.status,200,JSON.stringify(context.data));assert.equal(context.data.seatCount,undefined);
 const payload={...cmd('counter-order',0,1,null),occupancyRef:context.data.occupancyRef};
 assert.equal((await call(path+'/rounds',staff('a'),{...payload,items:[{...payload.items[0],seatNumber:1}]},csrf)).status,422);
 const order=await call(path+'/rounds',staff('a'),payload,csrf);assert.equal(order.status,201,JSON.stringify(order.data));assert.equal(order.data.totalCents,2598);
 assert.equal((await call(path+'/rounds',staff('a'),payload,csrf)).status,200);
 const check=await call(base+'checks/'+a.data.checkId,staff('a'));assert.equal(check.data.serviceKind,'COUNTER');assert.equal(check.data.tableLabel,a.data.label);
 assert.equal(check.data.balanceCents,2598);
 const queue=await call('/api/v1/vertice/kitchen/queue',staff('a'));assert.equal(queue.status,200,JSON.stringify(queue.data));
 const item=queue.data.items.find((i:any)=>i.tableLabel===a.data.label);assert.ok(item);
 const ticket=await call('/api/v1/vertice/print/jobs',staff('a'));assert.equal(ticket.status,200);assert.ok(ticket.data.jobs.some((j:any)=>j.ticket.some((l:any)=>l.tableLabel===a.data.label)));
 assert.throws(()=>db.prepare("INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES('nfc_bad','rst_a',?,'invalid-counter-tag-1234567890',?)").run(a.data.tableId,at),/VERTICE_COUNTER_NO_NFC/);
 assert.equal((await call(counter+'/configure',staff('a'),{enabled:false,expectedRevision:1,idempotencyKey:'disable'.padEnd(24,'0')},csrf)).status,409);
 for(let n=0;n<item.flow.length-1;n++){const step=await call('/api/v1/vertice/kitchen/items/'+item.id+'/advance',staff('a'),{expectedRevision:item.revision+n,idempotencyKey:('step'+n).padEnd(24,'0')},csrf);assert.equal(step.status,201,JSON.stringify(step.data));}
 const current=await call(base+'checks/'+a.data.checkId,staff('a'));
 const pay=await call(base+'checks/'+a.data.checkId+'/entries',staff('a'),{kind:'PAYMENT',paymentMethod:'PIX',amountCents:2598,reason:'Pago',expectedRevision:current.data.revision,idempotencyKey:'pay'.padEnd(24,'0'),closeParticipants:1},csrf);
 assert.equal(pay.status,201,JSON.stringify(pay.data));
 const receipt=await call(base+'documents/receipt/'+a.data.checkId,staff('a'));assert.equal(receipt.status,200);assert.equal(receipt.data.tableLabel,a.data.label);assert.equal(receipt.data.balanceCents,0);
 const b=await open('second');assert.equal(b.status,200,JSON.stringify(b.data));assert.equal(b.data.tableId,a.data.tableId);assert.notEqual(b.data.checkId,a.data.checkId);assert.notEqual(b.data.label,a.data.label);
 assert.equal((await call(path+'/rounds',staff('a'),payload,csrf)).status,409);
 assert.equal((await call(base+'documents/receipt/'+a.data.checkId,staff('a'))).data.tableLabel,a.data.label);
 assert.equal(db.prepare("SELECT closed_at FROM table_sessions WHERE id='occ_a'").get()?.closed_at,null);
 await Promise.all(waits);
});
