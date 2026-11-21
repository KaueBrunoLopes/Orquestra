import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyGuestContent,normalizeGuestContent,parseGuestContent,publicGuestInfo,safeSocialUrl} from '../src/guestContent.ts';
const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
const client=readFileSync(new URL('../../../apps/web/src/cliente/Cliente.tsx',import.meta.url),'utf8');
const sheet=readFileSync(new URL('../../../apps/web/src/cliente/GuestInfoSheet.tsx',import.meta.url),'utf8');
const restaurant=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
const editor=readFileSync(new URL('../../../apps/web/src/restaurante/GuestContentEditor.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');
const workflow=readFileSync(new URL('../../../.github/workflows/deploy-homolog.yml',import.meta.url),'utf8');

test('3.8-A: sem configuração todos os campos públicos ficam ocultos',()=>{
 const base=emptyGuestContent();
 assert.deepEqual(publicGuestInfo(base),{wifi:null,hours:null,accessibility:null,notice:null,social:{}});
 assert.deepEqual(parseGuestContent(null),base);
 assert.deepEqual(parseGuestContent('malformado'),base);
 assert.deepEqual(parseGuestContent('{}'),base);
});
test('3.8-A: validar campos, limitações, exclusão por desativação e Wi-Fi de visitantes',()=>{
 const base=emptyGuestContent();
 base.wifi={enabled:true,ssid:'Visitantes',note:'Solicite a senha à equipe'};
 base.hours={enabled:true,text:'Seg–sáb 11h–23h'};
 base.notice={enabled:false,text:'texto não publicado'};
 base.accessibility={enabled:true,text:'Entrada acessível'};
 base.social.instagram={enabled:true,url:'https://www.instagram.com/exemplo'};
 base.social.whatsapp={enabled:false,url:'https://wa.me/5567999999999'};
 const normalized=normalizeGuestContent(base);
 assert.ok(normalized);
 const out=publicGuestInfo(normalized);
 assert.equal(out.wifi?.ssid,'Visitantes');
 assert.equal(out.hours,'Seg–sáb 11h–23h');
 assert.equal(out.accessibility,'Entrada acessível');
 assert.equal(out.notice,null);
 assert.equal(out.social.instagram,'https://www.instagram.com/exemplo');
 assert.equal(out.social.whatsapp,undefined);
 assert.equal(normalizeGuestContent({...base,hours:{enabled:true,text:''}}),null);
 assert.equal(normalizeGuestContent({...base,wifi:{enabled:true,ssid:'',note:''}}),null);
 assert.equal(normalizeGuestContent({...base,notice:{enabled:true,text:'a'.repeat(401)}}),null);
 assert.equal(normalizeGuestContent({...base,notice:{enabled:true,text:'abc\u0001'}}),null);
 assert.equal(normalizeGuestContent({...base,social:{...base.social,instagram:{enabled:true,url:''}}}),null);
});
test('3.8-A: bloquear URL insegura e hosts de rede social falsos',()=>{
 for(const url of ['javascript:alert(1)','http://instagram.com/x','https://instagram.com.evil.test/x','https://x.com/x','https://user:pw@instagram.com/x','https://instagram.com/#frag','https://localhost/']){
  assert.equal(safeSocialUrl(url,'instagram'),false,url);
 }
 assert.equal(safeSocialUrl('https://www.instagram.com/restaurante','instagram'),true);
 assert.equal(safeSocialUrl('https://facebook.com/restaurante','facebook'),true);
 assert.equal(safeSocialUrl('https://www.tiktok.com/@restaurante','tiktok'),true);
 assert.equal(safeSocialUrl('https://wa.me/5567999999999','whatsapp'),true);
 assert.equal(safeSocialUrl('https://site-restaurante.com.br','website'),true);
 assert.equal(safeSocialUrl('https://www.instagram.com/exemplo','whatsapp'),false);
 assert.equal(safeSocialUrl('https://localhost:443/','website'),false);
});
test('3.8-A: API de leitura pública filtra campos e alteração exige sessão restaurante e versão',()=>{
 assert.match(api,/LEFT JOIN restaurant_guest_content gc ON gc.restaurant_id=n.restaurant_id/);
 assert.match(api,/guestInfo:publicGuestInfo\(parseGuestContent\(tag.guest_content_json\)\)/);
 assert.match(api,/if\(m==='GET'&&p==='\/api\/v1\/restaurant\/guest-content'\)/);
 assert.match(api,/if\(m==='PUT'&&p==='\/api\/v1\/restaurant\/guest-content'\)/);
 assert.match(api,/const auth=await restaurantAuth\(req,db\),body=await readBody\(req\)/);
 assert.match(api,/normalizeGuestContent\(body.content\)/);
 assert.match(api,/WHERE restaurant_id=\?',auth.restaurant_id/);
 assert.match(api,/ON CONFLICT\(restaurant_id\) DO UPDATE/);
 assert.match(api,/WHERE restaurant_guest_content.version=\?/);
 assert.match(api,/if\(changes\(result\)!==1\)fail\(409,'GUEST_CONTENT_CONFLICT'\)/);
 assert.match(api,/GUEST_CONTENT_UPDATED/);
 assert.match(api,/if\(m==='GET'&&p==='\/api\/v1\/public\/tags/);
 assert.doesNotMatch(api,/GUEST_CONTENT_UPDATED[^\n]*JSON.stringify\(content\)/);
});
test('3.8-A: cliente tem um único acesso contextual sem substituir WAITER/BILL',()=>{
 assert.match(client,/guestInfo\?:PublicGuestInfo/);
 assert.match(client,/className="client-guest-launch"/);
 assert.match(client,/guestOpen&&restaurant.guestInfo&&hasGuestInfo\(restaurant.guestInfo\)/);
 assert.match(client,/onClick=\{\(\)=>request\('WAITER'\)\}/);
 assert.match(client,/onClick=\{\(\)=>request\('BILL'\)\}/);
 assert.match(client,/tablePending.WAITER\|\|hasPending\('WAITER'\)/);
 assert.match(client,/tablePending.BILL\|\|hasPending\('BILL'\)/);
 assert.doesNotMatch(client,/Suas solicitações/);
 assert.match(sheet,/role="dialog" aria-modal="true"/);
 assert.match(sheet,/key==='Escape'/);
 assert.match(sheet,/rel="noopener noreferrer" referrerPolicy="no-referrer"/);
 assert.match(css,/ORQUESTRA 3\.8-A/);
 assert.match(css,/client-guest-overlay/);
 assert.match(css,/backdrop-filter:blur\(29px\) saturate\(150%\)/);
});
test('3.8-A: operação gerencia apenas conteúdo autorizado, campos individuais e aviso de publicação',()=>{
 assert.match(restaurant,/\['guest-info','Informações aos clientes',Info\]/);
 assert.match(restaurant,/GuestContentEditor onDirtyChange=\{setGuestContentDirty\}/);
 assert.match(editor,/\/restaurant\/guest-content/);
 assert.match(editor,/method:'PUT',body:JSON.stringify\(\{version,content:draft\}\)/);
 assert.match(editor,/if\(e instanceof ApiError&&e.code==='GUEST_CONTENT_CONFLICT'\)/);
 assert.match(editor,/tipo/i); // test removed below if no matching label? 
 assert.match(editor,/Qualquer pessoa com a URL pública|acessíveis a qualquer pessoa com a URL pública/);
 assert.match(editor,/wifi:.*enabled:false/);
 assert.match(editor,/SOCIAL|socials\.map/);
 assert.doesNotMatch(editor,/\/admin\/restaurants\/|menu_url|primary_color/);
 assert.match(workflow,/d1 migrations apply orquestra-homolog-db --remote/);
});
