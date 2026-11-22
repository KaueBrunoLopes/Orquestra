import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';

const assembled=await build({entryPoints:[new URL('../src/customerIdentity.ts',import.meta.url).pathname],
 platform:'node',target:'node22',format:'esm',bundle:true,write:false,logLevel:'silent'});
const moduleUrl='data:text/javascript;base64,'+Buffer.from(assembled.outputFiles![0].text).toString('base64');
const {normalizeCustomerIdentity,customerKeyAvailable,customerCollectionReady,protectIdentity,unprotectIdentity,occupancyLookup}=
 await import(moduleUrl) as typeof import('../src/customerIdentity.ts');

const secret=Buffer.alloc(32,37).toString('base64url');
test('3.9: nome/telefone normalizados com rejeicao de entradas excessivas e maliciosas',()=>{
 assert.deepEqual(normalizeCustomerIdentity({name:'  Ana  Maria ',phone:'(11) 99999-9999'}),{name:'Ana Maria',phone:'+5511999999999'});
 assert.deepEqual(normalizeCustomerIdentity({name:'João',phone:'+55 11 98888-7777'}),{name:'João',phone:'+5511988887777'});
 for(const input of [
  {name:'A',phone:'11999999999'}, {name:'Cliente <script>',phone:'11999999999'},
  {name:'Ana',phone:'11999'}, {name:'Ana',phone:'abcdefghijk'},
  {name:'Ana',phone:'55'.repeat(20)}, {name:'Ana',phone:'1'.repeat(300)},
  {name:'Ana',phone:null},{name:'Ana',phone:'+0 11 99999 9999'}
 ])assert.equal(normalizeCustomerIdentity(input),null,JSON.stringify(input));
});

test('3.9: AES-GCM cifrado e HMAC escopados por restaurante, não reverter com outra chave',async()=>{
 assert.equal(customerKeyAvailable(undefined),false);
 assert.equal(customerKeyAvailable('abc'),false);
 assert.equal(customerKeyAvailable(secret),true);
 assert.equal(customerCollectionReady({CUSTOMER_DATA_KEY:secret}),false,'segredo sozinho NÃO aprova LGPD');
 assert.equal(customerCollectionReady({CUSTOMER_DATA_KEY:secret,CUSTOMER_IDENTITY_LEGAL_APPROVED:'false'}),false);
 assert.equal(customerCollectionReady({CUSTOMER_DATA_KEY:secret,CUSTOMER_IDENTITY_LEGAL_APPROVED:'true'}),true);
 assert.equal(customerCollectionReady({CUSTOMER_IDENTITY_LEGAL_APPROVED:'true'}),false);
 const normalized=normalizeCustomerIdentity({name:'Paula Souza',phone:'11999999999'})!;
 const a=await protectIdentity(secret,'rst_a',normalized);
 const b=await protectIdentity(secret,'rst_b',normalized);
 assert.ok(a.nameCipher&&!a.nameCipher.includes('Paula'));
 assert.ok(a.phoneCipher&&!a.phoneCipher.includes(normalized.phone));
 assert.notEqual(a.phoneLookupDigest,b.phoneLookupDigest);
 assert.notEqual(a.phoneCipher,b.phoneCipher);
 assert.deepEqual(await unprotectIdentity(secret,'rst_a',{name_cipher:a.nameCipher,phone_cipher:a.phoneCipher}),normalized);
 await assert.rejects(unprotectIdentity(secret,'rst_b',{name_cipher:a.nameCipher,phone_cipher:a.phoneCipher}));
 const another=Buffer.alloc(32,41).toString('base64url');
 await assert.rejects(unprotectIdentity(another,'rst_a',{name_cipher:a.nameCipher,phone_cipher:a.phoneCipher}));
});

test('3.9: HMAC de ocupação preserva deduplicação por tenant sem gravar id operacional',async()=>{
 const first=await occupancyLookup(secret,'rst_a','occ_a');
 assert.equal(first,await occupancyLookup(secret,'rst_a','occ_a'));
 assert.notEqual(first,await occupancyLookup(secret,'rst_b','occ_a'));
 assert.notEqual(first,await occupancyLookup(secret,'rst_a','occ_b'));
 assert.equal(first.length,64);
});

test('3.9: regressão de privacidade e integração sem alteração de chamadas/WS/NFC',()=>{
 const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
 const routes=readFileSync(new URL('../src/customerRoutes.ts',import.meta.url),'utf8');
 const client=readFileSync(new URL('../../../apps/web/src/cliente/Cliente.tsx',import.meta.url),'utf8');
 const restaurant=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
 assert.match(api,/handleCustomerRoute\(req,url,env/);
 assert.match(api,/identificationEnabled:!!tag.identification_enabled&&customerCollectionReady\(env\)/);
 assert.match(routes,/clientAuth\(req,db,matched\[1\]\)/);
 assert.match(routes,/restaurantAuth\(req,db\)/);
 assert.match(routes,/CUSTOMER_DATA_KEY_UNAVAILABLE/);
 assert.match(routes,/CUSTOMER_PRIVACY_APPROVAL_REQUIRED/);
 assert.match(routes,/customerCollectionReady\(env\)/);
 assert.match(routes,/customerMatch&&\(m==='PATCH'\|\|m==='DELETE'\)/);
 assert.match(routes,/CUSTOMER_DELETE_CONFIRMATION/);
 assert.match(routes,/CUSTOMER_CORRECTED/);
 assert.match(routes,/CUSTOMER_DELETED/);
 assert.match(routes,/UPDATE customer_identifications SET status='SKIPPED',customer_id=NULL/);
 assert.match(routes,/JOIN restaurant_customer_settings cfg ON cfg.restaurant_id=cs.restaurant_id AND cfg.enabled=1/);
 assert.match(routes,/phone_lookup_digest/);
 assert.match(routes,/customer_visits/);
 assert.doesNotMatch(routes,/newEvent\(|drainEvents\(|event_outbox/);
 assert.doesNotMatch(routes,/console\.(log|info)\(/);
 assert.match(api,/WHERE n.public_tag_id=\?/);
 assert.match(api,/await cleanupInactiveSessions\(db\)/);
 assert.match(client,/CustomerIdentificationSheet/);
 assert.match(client,/action:'SKIP'/);
 assert.match(client,/action:'IDENTIFY'/);
 assert.match(restaurant,/tab==='customers'&&<RestaurantCustomers\/>/);
 const manager=readFileSync(new URL('../../../apps/web/src/restaurante/RestaurantCustomers.tsx',import.meta.url),'utf8');
 assert.match(manager,/CustomerRecordDialog/);
 assert.match(manager,/config\.privacyApproved/);
});
