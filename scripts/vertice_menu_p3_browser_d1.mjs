// MENU-P3: navegador real + build Vite + Worker real + D1 local descartável.
// Nenhuma API simulada, credencial real, banco remoto ou operação comercial.
import {createServer} from 'node:http';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {getPlatformProxy} from 'wrangler';
import {build} from 'esbuild';
delete process.env.CLOUDFLARE_API_TOKEN;
delete process.env.CLOUDFLARE_ACCOUNT_ID;
delete process.env.CF_API_TOKEN;
delete process.env.CF_ACCOUNT_ID;
process.env.WRANGLER_SEND_METRICS='false';
process.env.CI='1';
const dir=mkdtempSync(join(tmpdir(),'vertice-menu-p3-'));
let proxy,server,browser;
try{
 const config=join(dir,'wrangler.toml'),migrations=resolve('database/migrations');
 writeFileSync(config,['name = "vertice-menu-p3-local-proof"','compatibility_date = "2026-11-25"','[[d1_databases]]','binding = "DB"','database_name = "proof"','database_id = "00000000-0000-0000-0000-000000000097"','migrations_dir = '+JSON.stringify(migrations),''].join('\n'));
 const bin=join(dirname(createRequire(import.meta.url).resolve('wrangler/package.json')),'bin','wrangler.js');
 const applied=spawnSync(process.execPath,[bin,'d1','migrations','apply','proof','--local','--config',config],{encoding:'utf8',timeout:90000});
 assert.equal(applied.status,0,applied.stderr||applied.stdout);
 proxy=await getPlatformProxy({configPath:config,persist:{path:join(dir,'.wrangler','state','v3')}});
 const DB=proxy.env.DB;
 const run=(q,...args)=>DB.prepare(q).bind(...args).run();
 const first=(q,...args)=>DB.prepare(q).bind(...args).first();
 const all=async(q,...args)=>(await DB.prepare(q).bind(...args).all()).results;
 const sha=v=>createHash('sha256').update(v).digest('hex');
 const at=new Date().toISOString(),later=new Date(Date.now()+86400000).toISOString();
 const tag=t=>'local-proof-'+t+'-abcdefghijklmnopqrstuvwxyz012345';
 const pid='vmp_11111111-1111-4111-8111-111111111111',cid='vmc_11111111-1111-4111-8111-111111111111';
 const expected=readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort();
 assert.deepEqual((await all('SELECT name FROM d1_migrations ORDER BY id')).map(x=>x.name),expected);
 for(const t of ['a','b']){
  const rid='rst_local_'+t,table='tbl_local_'+t,occ='occ_local_'+t;
  await run('INSERT INTO restaurants(id,slug,name,created_at) VALUES(?,?,?,?)',rid,'proof-'+t,'Prova '+t,at);
  await run('INSERT INTO tables(id,restaurant_id,label,created_at) VALUES(?,?,?,?)',table,rid,'01',at);
  await run('INSERT INTO nfc_tags(id,restaurant_id,table_id,public_tag_id,created_at) VALUES(?,?,?,?,?)','tag_local_'+t,rid,table,tag(t),at);
  await run('INSERT INTO table_sessions(id,restaurant_id,table_id,opened_at) VALUES(?,?,?,?)',occ,rid,table,at);
  await run('INSERT INTO client_sessions(id,restaurant_id,table_session_id,token_digest,access_epoch,created_at,nfc_tag_id,tag_access_epoch) VALUES(?,?,?,?,1,?,?,1)','guest_local_'+t,rid,occ,sha('guest-token-'+t),at,'tag_local_'+t);
  await run('INSERT INTO vertice_restaurant_modules(restaurant_id,menu_enabled,orders_enabled,staff_enabled,kds_enabled,updated_at) VALUES(?,1,1,1,1,?)',rid,at);
  await run("INSERT INTO vertice_order_settings(restaurant_id,order_mode,nfc_needs_approval,updated_at) VALUES(?,'BOTH',0,?)",rid,at);
  await run("INSERT INTO vertice_staff_members(id,restaurant_id,display_name,role,pin_hash,pin_salt,created_at,updated_at) VALUES(?,?,?,'MANAGER',?,?,?,?)",'vst_local_'+t,rid,'Gerente '+t,'x'.repeat(64),'y'.repeat(24),at,at);
  await run('INSERT INTO vertice_staff_devices(id,restaurant_id,device_token_digest,label,authorized_at) VALUES(?,?,?,?,?)','vsd_local_'+t,rid,sha('device-token-'+t),'Prova',at);
  await run('INSERT INTO vertice_staff_sessions(id,restaurant_id,staff_id,device_id,token_digest,created_at,expires_at,mfa_verified_at) VALUES(?,?,?,?,?,?,?,?)','vss_local_'+t,rid,'vst_local_'+t,'vsd_local_'+t,sha('staff-token-'+t),at,later,at);
 }
 await run("INSERT INTO vertice_menu_categories(id,restaurant_id,name,created_at,updated_at) VALUES(?,'rst_local_a','Pratos',?,?)",cid,at,at);
 await run("INSERT INTO vertice_menu_products(id,restaurant_id,category_id,name,price_cents,created_at,updated_at) VALUES(?,'rst_local_a',?,'Prato',1299,?,?)",pid,cid,at,at);
 const out=await build({entryPoints:[resolve('services/api/src/index.ts')],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent'});
 const worker=(await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'))).default;
 const origin='http://127.0.0.1:4173';
 const env={DB,APP_ORIGIN:origin,ENVIRONMENT:'homologation',ROOMS:{idFromName:s=>s,get:()=>({fetch:async()=>new Response('ok')})}};
 const staff=t=>'tooru_staff=staff-token-'+t+'; tooru_vdev=device-token-'+t;
 const guest=t=>'tooru_client=guest-token-'+t;
 const staffCsrf=t=>sha('vertice-csrf:v1:staff-session:staff-token-'+t);
 async function call(path,cookie,body,csrf,method){
  const waits=[],headers={cookie,'cf-connecting-ip':'198.51.100.7'};
  if(body!==undefined){headers.origin=origin;headers['content-type']='application/json';if(csrf)headers['x-csrf-token']=csrf;}
  const res=await worker.fetch(new Request(origin+path,{method:method??(body===undefined?'GET':'POST'),headers,body:body===undefined?undefined:JSON.stringify(body)}),env,{waitUntil:p=>waits.push(p)});
  const raw=await res.text();await Promise.all(waits);return {status:res.status,data:raw?JSON.parse(raw):null};
 }

 const orders='/api/v1/public/tags/'+tag('a')+'/vertice/orders',kitchen='/api/v1/vertice/kitchen/',finance='/api/v1/vertice/finance/basic/';
 const staffOrders='/api/v1/vertice/orders/tables/tbl_local_a';
 const key=()=>crypto.randomUUID();
 const expectStatus=(r,status)=>{assert.equal(r.status,status,JSON.stringify(r.data));return r.data;};
 const count=async table=>Number((await first('SELECT COUNT(*) AS n FROM '+table)).n);
 const pid2='vmp_22222222-2222-4222-8222-222222222222';
 await run("INSERT INTO vertice_menu_products(id,restaurant_id,category_id,name,description,price_cents,created_at,updated_at) VALUES(?,'rst_local_a',?,'Suco fictício','Laranja',500,?,?)",pid2,cid,at,at);
 const initialSettings=expectStatus(await call('/api/v1/vertice/orders/settings',staff('a')),200);
 expectStatus(await call('/api/v1/vertice/orders/settings',staff('a'),{revision:initialSettings.revision,orderMode:'BOTH',nfcNeedsApproval:true},staffCsrf('a'),'PATCH'),200);
 const kSettings=expectStatus(await call(kitchen+'settings',staff('a')),200);
 const flow=[{label:'Recebido',state:'RECEIVED'},{label:'Em preparo',state:'IN_PREPARATION'},{label:'Pronto',state:'READY'}],hot='vks_'+key(),bar='vks_'+key();
 expectStatus(await call(kitchen+'settings',staff('a'),{revision:kSettings.revision,config:{mode:'SECTORS',flow,stations:[{id:hot,name:'Cozinha quente',flow},{id:bar,name:'Bar',flow}],assignments:{[pid]:hot,[pid2]:bar}}},staffCsrf('a'),'PATCH'),200);
 // Mesmo proxy local do Vite usado pela varredura existente. Sem interceptação Playwright.
 server=createServer(async(req,res)=>{
  try{
   const chunks=[];for await(const c of req)chunks.push(c);
   const headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(typeof v==='string')headers.set(k,v);
   headers.set('cf-connecting-ip','198.51.100.10');
   const body=chunks.length&&!['GET','HEAD'].includes(req.method)?Buffer.concat(chunks):undefined;
   const waits=[];
   const response=await worker.fetch(new Request(origin+req.url,{method:req.method,headers,body}),env,{waitUntil:p=>waits.push(p)});
   const out={};response.headers.forEach((v,k)=>{if(k!=='set-cookie')out[k]=v;});
   const cookies=response.headers.getSetCookie?.()??[];if(cookies.length)out['set-cookie']=cookies;
   res.writeHead(response.status,out);res.end(Buffer.from(await response.arrayBuffer()));await Promise.all(waits);
  }catch(e){if(!res.headersSent)res.writeHead(500);res.end(String(e));}
 });
 server.on('upgrade',(_req,socket)=>socket.destroy()); // websocket não é objeto desta prova
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(8787,'127.0.0.1',resolve);});
 browser=await chromium.launch({headless:true});
 const errors=[];
 async function openClient(){
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  const sent=[],quickSent=[];
  page.on('request',req=>{if(req.method()==='POST'){const path=new URL(req.url()).pathname;if(path===orders+'/rounds')sent.push({body:req.postDataJSON(),csrf:req.headers()['x-csrf-token']});if(path.endsWith('/quick-requests'))quickSent.push(req.postDataJSON());}});
  await page.goto(origin+'/t/'+tag('a'));
  await page.locator('button[data-action="menu"]').click();
  const sheet=page.getByRole('dialog',{name:'Explore o cardápio'});
  await sheet.getByRole('button',{name:'Abrir sacola'}).waitFor();
  const cookies=await context.cookies(origin);assert.ok(cookies.some(c=>c.name==='tooru_client'),'sessão emitida pelo Worker');
  return {context,page,sheet,sent,quickSent,cookie:cookies.map(c=>c.name+'='+c.value).join('; ')};
 }
 const a=await openClient(),b=await openClient();
 assert.notEqual(a.cookie,b.cookie,'clientes independentes');
 const add=async(client,name,qty,note='')=>{
  await client.sheet.getByRole('button',{name:'Ver detalhes de '+name,exact:true}).click();
  await client.sheet.getByRole('spinbutton',{name:'Quantidade do produto',exact:true}).fill(String(qty));
  await client.sheet.getByLabel('Observações do produto').fill(note);
  await client.sheet.getByRole('button',{name:/Adicionar à sacola/}).click();
 };
 await add(a,'Prato',2,'Sem cebola');await add(a,'Suco fictício',1);
 await add(b,'Suco fictício',1);
 await a.sheet.getByRole('button',{name:'Abrir sacola'}).click();
 await b.sheet.getByRole('button',{name:'Abrir sacola'}).click();
 assert.equal(a.sent.length+b.sent.length,0);assert.equal(a.quickSent.length+b.quickSent.length,0);assert.equal(await count('vertice_order_items'),0,'sacola local não lança itens');
 const confirm=async(client)=>{
  const resp=client.page.waitForResponse(r=>new URL(r.url()).pathname===orders+'/rounds'&&r.request().method()==='POST');
  const before=client.sent.length;await client.sheet.getByRole('button',{name:'Revisar pedido'}).click();assert.equal(client.sent.length,before,'revisão não envia pedidos');
  await client.sheet.getByRole('button',{name:'Confirmar pedido'}).click();
  return await resp;
 };
 const created=await confirm(a);assert.equal(created.status(),201,await created.text());
 const receipt=await created.json();assert.equal(receipt.totalCents,3098);assert.equal(receipt.awaitingApproval,true);
 await a.sheet.getByText('Pedido registrado:',{exact:false}).waitFor();
 assert.equal(a.sent.length,1);assert.deepEqual(a.sent[0].body.items,[{productId:pid,productRevision:1,quantity:2,seatNumber:null,note:'Sem cebola'},{productId:pid2,productRevision:1,quantity:1,seatNumber:null,note:''}]);
 assert.equal(await count('vertice_checks'),1);assert.equal(await count('vertice_check_rounds'),1);assert.equal(await count('vertice_order_items'),2);
 const replay=expectStatus(await call(orders+'/rounds',a.cookie,a.sent[0].body,a.sent[0].csrf),200);
 assert.equal(replay.roundId,receipt.roundId);assert.equal(replay.reused,true);assert.equal(await count('vertice_order_items'),2);
 assert.equal((await call(orders+'/rounds',b.cookie,a.sent[0].body,a.sent[0].csrf)).status,403,'CSRF de outra sessão');
 assert.deepEqual((await all("SELECT state,seat_number FROM vertice_order_items")).map(x=>[x.state,x.seat_number]),[['AWAITING_APPROVAL',null],['AWAITING_APPROVAL',null]]);
 assert.equal(expectStatus(await call(kitchen+'queue',staff('a')),200).items.length,0,'aguardando aprovação não chega ao KDS');
 const stale=await confirm(b);assert.equal(stale.status(),409,await stale.text());
 const conflictAlert=b.sheet.getByText('A comanda mudou.',{exact:false});
 await conflictAlert.waitFor();
 assert.equal(await conflictAlert.count(),1,'conflito da comanda deve ter um único alerta no DOM');
 assert.equal(await count('vertice_check_rounds'),1,'conflito não cria rodada');
 const pending=expectStatus(await call('/api/v1/vertice/orders/actions/queue',staff('a')),200).pendingRounds;
 assert.equal(pending.length,1);
 const approval={expectedRevision:pending[0].expectedRevision,idempotencyKey:key()},ap='/api/v1/vertice/orders/rounds/'+pending[0].id+'/approve';
 const approvals=await Promise.all([call(ap,staff('a'),approval,staffCsrf('a')),call(ap,staff('a'),approval,staffCsrf('a'))]);
 assert.deepEqual(approvals.map(x=>x.status).sort(),[200,201]);
 const queue=expectStatus(await call(kitchen+'queue',staff('a')),200).items;
 assert.equal(queue.length,2);assert.deepEqual([...new Set(queue.map(i=>i.stationName))].sort(),['Bar','Cozinha quente']);
 assert.ok(queue.every(i=>i.state==='RECEIVED'&&!('unitPriceCents' in i)));
 assert.equal(expectStatus(await call(kitchen+'queue',staff('b')),200).items.length,0);
 // Pedido direto e corrida entre NFC e garçom sobre a mesma revisão.
 const settings=expectStatus(await call('/api/v1/vertice/orders/settings',staff('a')),200);
 expectStatus(await call('/api/v1/vertice/orders/settings',staff('a'),{revision:settings.revision,orderMode:'BOTH',nfcNeedsApproval:false},staffCsrf('a'),'PATCH'),200);
 const g=expectStatus(await call(orders+'/context',b.cookie),200),w=expectStatus(await call(staffOrders+'/context',staff('a')),200);
 assert.equal(g.expectedVersion,w.expectedVersion);assert.ok(!('seatCount' in g)&&!('totalCents' in g));
 const line={productId:pid2,productRevision:1,quantity:1,seatNumber:null,note:''};
 const command=(c,seatNumber)=>({expectedVersion:c.expectedVersion,occupancyRef:c.occupancyRef,idempotencyKey:key(),items:[{...line,seatNumber}]});
 const race=await Promise.all([call(orders+'/rounds',b.cookie,command(g,null),g.csrfToken),call(staffOrders+'/rounds',staff('a'),command(w,1),w.csrfToken)]);
 assert.deepEqual(race.map(x=>x.status).sort(),[201,409],JSON.stringify(race));
 assert.equal(await count('vertice_check_rounds'),2);assert.equal(await count('vertice_order_items'),3);
 const w2=expectStatus(await call(staffOrders+'/context',staff('a')),200);
 expectStatus(await call(staffOrders+'/rounds',staff('a'),command(w2,1),w2.csrfToken),201);
 assert.equal(await count('vertice_checks'),1);assert.equal(await count('vertice_check_rounds'),3);assert.equal(await count('vertice_order_items'),4);
 const dueBefore=expectStatus(await call(finance+'queue',staff('a')),200).occupancies[0];
 assert.equal(dueBefore.balanceCents,4098);assert.equal(dueBefore.pendingItems,4);
 const settlement=x=>({occupancyId:x.occupancyId,tableId:x.tableId,expectedRevision:x.revision,amountCents:4098,paymentMethod:'PIX',idempotencyKey:key()});
 assert.equal((await call(finance+'settle',staff('a'),settlement(dueBefore),staffCsrf('a'))).status,409);
 for(const item of expectStatus(await call(kitchen+'queue',staff('a')),200).items){
  const path=kitchen+'items/'+item.id+'/advance';
  const prep=expectStatus(await call(path,staff('a'),{expectedRevision:item.revision,idempotencyKey:key()},staffCsrf('a')),201);
  assert.equal(prep.state,'IN_PREPARATION');
  const ready=expectStatus(await call(path,staff('a'),{expectedRevision:prep.revision,idempotencyKey:key()},staffCsrf('a')),201);
  assert.equal(ready.state,'READY');
 }
 const due=expectStatus(await call(finance+'queue',staff('a')),200).occupancies[0];assert.equal(due.balanceCents,4098);assert.equal(due.pendingItems,0);
 const pay=settlement(due);
 assert.equal((await call(finance+'settle',staff('b'),pay,staffCsrf('b'))).status,409);
 const closed=expectStatus(await call(finance+'settle',staff('a'),pay,staffCsrf('a')),201);
 assert.equal(expectStatus(await call(finance+'settle',staff('a'),pay,staffCsrf('a')),200).closureId,closed.closureId);
 assert.equal(Number((await first("SELECT COUNT(*) AS n FROM vertice_financial_entries WHERE kind='PAYMENT'")).n),1);
 assert.equal(Number((await first('SELECT SUM(signed_cents) AS n FROM vertice_financial_effects')).n),0);
 assert.ok((await first("SELECT closed_at FROM table_sessions WHERE id='occ_local_a'")).closed_at);
 assert.equal((await first("SELECT closed_at FROM table_sessions WHERE id='occ_local_b'")).closed_at,null);
 assert.equal((await call(orders+'/context',a.cookie)).status,410);assert.equal((await call(orders+'/context',b.cookie)).status,410);
 assert.equal((await all('PRAGMA foreign_key_check')).length,0);assert.deepEqual(errors,[]);
 await a.context.close();await b.context.close();
 console.log('PASS MENU-P3: browser real + Worker + D1 local, sacola sem lançamento prévio, NFC coletivo, replay, conflito entre clientes, aprovação, setores, corrida NFC/garçom, comanda única R$40,98, baixa idempotente e revogação.');

 // MENU-P4: publicar via portal autenticado, novo atendimento real e navegador.
 await run('INSERT INTO restaurant_accounts(id,restaurant_id,password_hash) VALUES(?,?,?)','acc_local_a','rst_local_a','x');
 await run('INSERT INTO auth_sessions(id,restaurant_id,account_id,token_digest,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?,?)','rs_local_a','rst_local_a','acc_local_a',sha('portal-token-a'),at,later,at);
 const portal='tooru_rest=portal-token-a',catalogCsrf=sha('vertice-csrf:v1:restaurant-catalog:portal-token-a');
 const productPath='/api/v1/restaurant/vertice/menu/products/'+pid;
 const groupId='group_size_000001',optionId='option_large_0001';
 const groups=[{id:groupId,name:'Tamanho',min:1,max:1,options:[{id:optionId,name:'Grande',extraCents:500,available:true},{id:'option_small_0001',name:'Pequeno',extraCents:0,available:true}]}];
 expectStatus(await call(productPath+'/option-draft',portal,{revision:0,groups},catalogCsrf,'PATCH'),200);
 expectStatus(await call(productPath+'/option-publish',portal,{revision:1,productRevision:1},catalogCsrf,'PATCH'),200);
 const promo=expectStatus(await call(productPath+'/presentation',portal,{revision:2,featured:true,kind:'COMBO',offer:{priceCents:999,startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+600000).toISOString()}},catalogCsrf,'PATCH'),200);
 const c=await openClient(),d=await openClient();
 await c.sheet.getByRole('button',{name:'Ver detalhes de Prato',exact:true}).click();
 assert.equal(await c.sheet.getByRole('button',{name:'Selecione os complementos'}).isDisabled(),true);
 await c.sheet.getByRole('checkbox',{name:/Grande/}).check();
 await c.sheet.getByRole('spinbutton',{name:'Quantidade do produto',exact:true}).fill('2');
 await c.sheet.getByLabel('Observações do produto').fill('Sem cebola');
 await c.sheet.getByRole('button',{name:/Adicionar à sacola/}).click();
 await c.sheet.getByRole('button',{name:'Abrir sacola'}).click();
 await c.sheet.getByText('Tamanho: Grande',{exact:true}).waitFor();
 assert.equal(c.sent.length,0);assert.equal(await count('vertice_order_items'),4);
 const response=await confirm(c);assert.equal(response.status(),201,await response.text());const receipt4=await response.json();assert.equal(receipt4.totalCents,2998);assert.equal(receipt4.awaitingApproval,false);
 await c.sheet.getByText('Pedido registrado:',{exact:false}).waitFor();
 assert.deepEqual(c.sent[0].body.items,[{productId:pid,productRevision:3,quantity:2,seatNumber:null,note:'Sem cebola',selections:[{groupId,optionIds:[optionId]}],offerRef:promo.offer.id}]);
 const stored=await first('SELECT unit_price_cents,base_unit_price_cents,regular_unit_price_cents,offer_ref,option_snapshot_json FROM vertice_order_items WHERE round_id=?',receipt4.roundId);
 assert.equal(stored.unit_price_cents,1499);assert.equal(stored.base_unit_price_cents,999);assert.equal(stored.regular_unit_price_cents,1299);assert.equal(stored.offer_ref,promo.offer.id);assert.equal(JSON.parse(stored.option_snapshot_json)[0].optionName,'Grande');
 const own=expectStatus(await call(orders+'/status',c.cookie),200);assert.equal(own.items.length,1);assert.equal(own.items[0].state,'RECEIVED');assert.deepEqual(own.items[0].options,['Tamanho: Grande']);assert.equal(own.items[0].lineValueCents,2998);assert.equal(own.items[0].note,'Sem cebola');
 assert.deepEqual(expectStatus(await call(orders+'/status',d.cookie),200).items,[]);
 await c.sheet.getByRole('button',{name:'Acompanhar pedido',exact:true}).click();await c.sheet.getByText('Recebido',{exact:true}).waitFor();
 const currentKds=expectStatus(await call(kitchen+'queue',staff('a')),200).items;assert.equal(currentKds.length,1);assert.equal(currentKds[0].name,'Prato · Tamanho: Grande');assert.equal(currentKds[0].note,'Sem cebola');assert.equal(currentKds[0].stationName,'Cozinha quente');
 const waiter=expectStatus(await call(staffOrders+'/context',staff('a')),200);
 const waiterOrder={...c.sent[0].body,expectedVersion:waiter.expectedVersion,occupancyRef:waiter.occupancyRef,idempotencyKey:key(),items:[{...c.sent[0].body.items[0],quantity:1,seatNumber:2}]};
 const staffReceipt=expectStatus(await call(staffOrders+'/rounds',staff('a'),waiterOrder,waiter.csrfToken),201);assert.equal(staffReceipt.totalCents,1499);
 assert.equal(expectStatus(await call(orders+'/status',c.cookie),200).items.length,1);
 const due4=expectStatus(await call(finance+'queue',staff('a')),200).occupancies.find(x=>x.tableId==='tbl_local_a');assert.equal(due4.balanceCents,4497);
 const item4=currentKds[0],prep4=expectStatus(await call(kitchen+'items/'+item4.id+'/advance',staff('a'),{expectedRevision:item4.revision,idempotencyKey:key()},staffCsrf('a')),201);
 await c.sheet.getByRole('button',{name:'Atualizar pedidos'}).click();await c.sheet.getByText('Em preparo',{exact:true}).waitFor();
 assert.equal(prep4.state,'IN_PREPARATION');
 // Alteração posterior do catálogo não retroage; reenvio do mesmo comando continua válido.
 expectStatus(await call(productPath+'/presentation',portal,{revision:3,featured:false,kind:'COMBO',offer:null},catalogCsrf,'PATCH'),200);
 assert.equal(expectStatus(await call(orders+'/rounds',c.cookie,c.sent[0].body,c.sent[0].csrf),200).roundId,receipt4.roundId);
 assert.equal((await first('SELECT unit_price_cents FROM vertice_order_items WHERE round_id=?',receipt4.roundId)).unit_price_cents,1499);
 assert.deepEqual(errors,[]);assert.equal((await all('PRAGMA foreign_key_check')).length,0);
 assert.equal(c.quickSent.length+d.quickSent.length,0);assert.equal(await count('quick_requests'),0,'pedido do cardápio não gera chamado rápido');
 await c.context.close();await d.context.close();
 console.log('PASS MENU-P4: editor API real, complementos obrigatórios, combo, destaque, promoção, navegador NFC, preço snapshot, equipe, KDS, comanda e status isolado.');
}finally{
 if(browser)await browser.close();
 if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 if(proxy)await proxy.dispose();
 rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}
