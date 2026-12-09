/** MENU-P4B1 — Worker real + SQLite descartável, rascunhos privados. */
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
async function call(path:string,cookie:string,body?:unknown,csrf?:string|null,method?:string,staffCsrf?:string){
 const headers:Record<string,string>={cookie,'cf-connecting-ip':'198.51.100.7'};
 if(body!==undefined){headers.origin=origin;headers['content-type']='application/json';if(csrf)headers['x-csrf-token']=csrf;if(staffCsrf)headers['x-staff-csrf-token']=staffCsrf;}
 const res=await worker.fetch(new Request(origin+path,{method:method??(body===undefined?'GET':'POST'),headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx);
 const value=await res.text();return {status:res.status,data:value?JSON.parse(value):null};
}
const cmd=(key:string,version:number,productRevision=1,seatNumber:number|null=1)=>({idempotencyKey:key.padEnd(24,'0'),expectedVersion:version,items:[{productId:pid,productRevision,quantity:2,seatNumber,note:'Sem cebola'}]});
const count=(table:string)=>Number((db.prepare('SELECT count(*) AS n FROM '+table).get() as any).n);

test('P4B1: rascunho privado, isolamento, CSRF, revisão concorrente e catálogo inalterado',async()=>{
 const p='/api/v1/restaurant/vertice/menu/products/'+pid+'/option-draft',portal='tooru_rest=portal-token-a',other='tooru_rest=portal-token-b',csrf=sha('vertice-csrf:v1:restaurant-catalog:portal-token-a'),csrfB=sha('vertice-csrf:v1:restaurant-catalog:portal-token-b');
 const groups=[{id:'group_size_000001',name:'Tamanho',min:1,max:1,options:[{id:'option_large_0001',name:'Grande',extraCents:500,available:true}]}];
 const body={revision:0,groups};
 assert.equal((await call(p,'')).status,401);
 assert.equal((await call(p,other)).status,404);
 assert.deepEqual((await call(p,portal)).data,{productId:pid,revision:0,groups:[],published:false});
 assert.equal((await call(p,portal,body,null,'PATCH')).status,403);
 assert.equal((await call(p,other,body,csrfB,'PATCH')).status,409);
 assert.equal((await call(p,portal,{...body,published:true},csrf,'PATCH')).status,422);
 assert.equal((await call(p,portal,{...body,groups:[{...groups[0],min:2}]},csrf,'PATCH')).status,422);
 assert.equal(count('vertice_menu_option_drafts'),0);
 const pair=await Promise.all([call(p,portal,body,csrf,'PATCH'),call(p,portal,body,csrf,'PATCH')]);
 assert.deepEqual(pair.map(x=>x.status).sort(),[200,409],JSON.stringify(pair));
 assert.deepEqual((await call(p,portal)).data,{productId:pid,revision:1,groups,published:false});
 assert.equal(count('vertice_menu_option_drafts'),1);
 assert.equal((db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action='VERTICE_OPTION_DRAFT_SAVED'").get() as any).n,1);
 assert.equal((await call(p,other)).status,404);
 const publicMenu=await call('/api/v1/public/tags/'+tag('a')+'/vertice/menu',guest('a'));
 assert.equal(publicMenu.status,200);
 assert.equal(publicMenu.data.products[0].priceCents,1299);
 assert.equal(publicMenu.data.products[0].revision,1);
 assert.ok(!JSON.stringify(publicMenu.data).includes('option_large_0001'));
 assert.equal(count('vertice_order_items'),0);
 db.exec("UPDATE vertice_restaurant_modules SET orders_enabled=1 WHERE restaurant_id='rst_a'");
 const g=await call(pGuest('a')+'/context',guest('a'));
 assert.equal(g.status,200);
 const placed=await call(pGuest('a')+'/rounds',guest('a'),{...cmd('draft-not-active',0,1,null),occupancyRef:g.data.occupancyRef},g.data.csrfToken);
 assert.equal(placed.status,201,JSON.stringify(placed.data));assert.equal(placed.data.totalCents,2598);
 const cleared=await call(p,portal,{revision:1,groups:[]},csrf,'PATCH');assert.equal(cleared.status,200);
 assert.deepEqual(cleared.data,{productId:pid,revision:2,groups:[],published:false});
 assert.equal((db.prepare('SELECT unit_price_cents FROM vertice_order_items').get() as any).unit_price_cents,1299);
 db.exec("UPDATE vertice_restaurant_modules SET menu_enabled=0,orders_enabled=0 WHERE restaurant_id='rst_a'");
 assert.equal((await call(p,portal)).status,404);
 assert.equal((await call(p,portal,{revision:2,groups},csrf,'PATCH')).status,404);
 assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
 await Promise.all(waits);
});

 test('P4: publicar com revisão, seleção exigida, cálculo servidor e snapshot preservado',async()=>{
 const path='/api/v1/restaurant/vertice/menu/products/'+pid,portal='tooru_rest=portal-token-a',csrf=sha('vertice-csrf:v1:restaurant-catalog:portal-token-a');
 db.exec("UPDATE vertice_restaurant_modules SET menu_enabled=1,orders_enabled=1 WHERE restaurant_id='rst_a'");
 const groups=[{id:'group_size_000001',name:'Tamanho',min:1,max:1,options:[{id:'option_large_0001',name:'Grande',extraCents:500,available:true}]}];
 const d=await call(path+'/option-draft',portal,{revision:2,groups},csrf,'PATCH');assert.equal(d.status,200,JSON.stringify(d.data));
 const pub=await call(path+'/option-publish',portal,{revision:3,productRevision:1},csrf,'PATCH');assert.equal(pub.status,200,JSON.stringify(pub.data));
 assert.equal((await call(path+'/option-publish',portal,{revision:3,productRevision:1},csrf,'PATCH')).status,409);
 const menu=await call('/api/v1/public/tags/'+tag('a')+'/vertice/menu',guest('a'));assert.equal(menu.status,200);assert.deepEqual(menu.data.products[0].optionGroups,groups);
 const g=await call(pGuest('a')+'/context',guest('a'));assert.equal(g.status,200);
 const base={...cmd('with-options',g.data.expectedVersion,2,null),occupancyRef:g.data.occupancyRef};
 assert.equal((await call(pGuest('a')+'/rounds',guest('a'),base,g.data.csrfToken)).status,422);
 const selected={...base,items:[{...base.items[0],selections:[{groupId:'group_size_000001',optionIds:['option_large_0001']}]}]};
 const result=await call(pGuest('a')+'/rounds',guest('a'),selected,g.data.csrfToken);assert.equal(result.status,201,JSON.stringify(result.data));assert.equal(result.data.totalCents,3598);
 assert.equal((await call(pGuest('a')+'/rounds',guest('a'),selected,g.data.csrfToken)).data.roundId,result.data.roundId);
 const snap=db.prepare('SELECT unit_price_cents,base_unit_price_cents,option_snapshot_json FROM vertice_order_items WHERE round_id=?').get(result.data.roundId) as any;
 assert.equal(snap.unit_price_cents,1799);assert.equal(snap.base_unit_price_cents,1299);assert.equal(JSON.parse(snap.option_snapshot_json)[0].optionName,'Grande');
 assert.throws(()=>db.exec("UPDATE vertice_order_items SET option_snapshot_json='[]'"),/VERTICE_ITEM_SNAPSHOT_IMMUTABLE/);
 assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);await Promise.all(waits);
 });

test('P4: promoção com vigência e referência, status próprio e combo configurado',async()=>{
 const path='/api/v1/restaurant/vertice/menu/products/'+pid,portal='tooru_rest=portal-token-a',csrf=sha('vertice-csrf:v1:restaurant-catalog:portal-token-a');
 const offer={priceCents:999,startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+60000).toISOString()};
 const pres=await call(path+'/presentation',portal,{revision:2,featured:true,kind:'COMBO',offer},csrf,'PATCH');assert.equal(pres.status,200,JSON.stringify(pres.data));
 const menu=await call('/api/v1/public/tags/'+tag('a')+'/vertice/menu',guest('a'));assert.equal(menu.data.products[0].priceCents,999);assert.equal(menu.data.products[0].regularPriceCents,1299);assert.equal(menu.data.products[0].kind,'COMBO');assert.equal(menu.data.products[0].featured,true);
 const g=await call(pGuest('a')+'/context',guest('a'));
 const body={...cmd('active-offer',g.data.expectedVersion,3,null),occupancyRef:g.data.occupancyRef};body.items[0]={...body.items[0],selections:[{groupId:'group_size_000001',optionIds:['option_large_0001']}]} as any;
 assert.equal((await call(pGuest('a')+'/rounds',guest('a'),body,g.data.csrfToken)).status,409);
 const sent={...body,items:[{...body.items[0],offerRef:pres.data.offer.id}]};const result=await call(pGuest('a')+'/rounds',guest('a'),sent,g.data.csrfToken);assert.equal(result.status,201,JSON.stringify(result.data));assert.equal(result.data.totalCents,2998);
 const status=await call(pGuest('a')+'/status',guest('a'));assert.equal(status.status,200);assert.equal(status.data.items.length,3);assert.ok(status.data.items.some((i:any)=>i.roundId===result.data.roundId&&i.options.includes('Tamanho: Grande')));assert.ok(!JSON.stringify(status.data).includes('totalCents'));
 assert.equal((await call(pGuest('a')+'/status',guest('b'))).status,409);
 db.prepare('UPDATE vertice_menu_products SET offer_json=? WHERE id=?').run(JSON.stringify({...pres.data.offer,endsAt:new Date(Date.now()-1000).toISOString()}),pid);
 const current=await call(pGuest('a')+'/context',guest('a'));
 assert.equal((await call(pGuest('a')+'/rounds',guest('a'),{...sent,idempotencyKey:'expired-offer-0000000001',expectedVersion:current.data.expectedVersion},current.data.csrfToken)).status,409);
 assert.equal((await call(pGuest('a')+'/rounds',guest('a'),sent,g.data.csrfToken)).data.roundId,result.data.roundId);
 assert.equal((db.prepare('SELECT unit_price_cents FROM vertice_order_items WHERE round_id=?').get(result.data.roundId) as any).unit_price_cents,1499);
 await Promise.all(waits);
});

test('P5: limites de status e pedido por mesa, revogação e resposta sem cache',async()=>{
 const path=pGuest('a'),session='guest_a',rid='rst_a',window=new Date(Math.floor(Date.now()/60000)*60000).toISOString();
 const res=await worker.fetch(new Request(origin+path+'/status',{headers:{cookie:guest('a')}}),env,ctx);
 assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');
 db.prepare("INSERT INTO security_rate_limits(scope,key_digest,window_start,attempts) VALUES(?,?,?,?) ON CONFLICT(scope,key_digest) DO UPDATE SET window_start=excluded.window_start,attempts=excluded.attempts").run('vertice-order-status',sha(JSON.stringify([rid,session])),window,30);
 assert.equal((await call(path+'/status',guest('a'))).status,429);
 const g=await call(path+'/context',guest('a'));assert.equal(g.status,200);
 db.prepare("INSERT INTO security_rate_limits(scope,key_digest,window_start,attempts) VALUES(?,?,?,?) ON CONFLICT(scope,key_digest) DO UPDATE SET window_start=excluded.window_start,attempts=excluded.attempts").run('vertice-order-table',sha(JSON.stringify([rid,'tbl_a'])),window,180);
 const before=count('vertice_check_rounds');const denied=await call(path+'/rounds',guest('a'),{...cmd('p5-rate-limited',g.data.expectedVersion,3,null),occupancyRef:g.data.occupancyRef},g.data.csrfToken);assert.equal(denied.status,429);assert.equal(count('vertice_check_rounds'),before);
 db.prepare('UPDATE client_sessions SET revoked_at=? WHERE id=?').run(at,session);
 assert.equal((await call(path+'/status',guest('a'))).status,410);
 assert.equal((await call(path+'/context',guest('a'))).status,410);
 await Promise.all(waits);
});

test('P6: diagnóstico de modo por restaurante, sem habilitação silenciosa',async()=>{
 const path='/api/v1/restaurant/vertice/menu',portal='tooru_rest=portal-token-a',other='tooru_rest=portal-token-b';
 const a=await call(path,portal),b=await call(path,other);assert.equal(a.status,200);assert.equal(b.status,200);
 assert.equal(a.data.orderSetup.mode,'BOTH');assert.equal(a.data.orderSetup.orders,true);assert.equal(a.data.orderSetup.restaurantSlug,'rest-a');
 assert.equal(b.data.orderSetup.orders,false);assert.equal(b.data.orderSetup.restaurantSlug,'rest-b');
 assert.equal((await call(path,'')).status,401);
 assert.equal((await call(pGuest('b')+'/context',guest('b'))).status,404);
 assert.equal((db.prepare("SELECT orders_enabled FROM vertice_restaurant_modules WHERE restaurant_id='rst_b'").get() as any).orders_enabled,0);
});
