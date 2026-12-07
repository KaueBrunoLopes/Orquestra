import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {EMPTY_TOORU_CONTACT,normalizeTooruContactSettings,parseTooruContactSettings,publicTooruContactUrl,safeTooruContactUrl} from '../src/tooruContact.ts';

const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
const editor=readFileSync(new URL('../../../apps/web/src/admin/AdminTooruContactEditor.tsx',import.meta.url),'utf8');
const client=readFileSync(new URL('../../../apps/web/src/cliente/Cliente.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');

test('link de contato: somente HTTPS público, sem credenciais, IP local ou URL fictícia',()=>{
 for(const url of [
  'https://toorusolucoes.com.br',
  'https://toorusolucoes.com.br/contato',
  'https://toorusolucoes.com.br/#fale-conosco',
  'https://wa.me/5567999999999'
 ])assert.equal(safeTooruContactUrl(url),true,url);
 for(const url of [
  '', 'http://toorusolucoes.com.br','javascript:alert(1)','data:text/html,alert(1)',
  'https://localhost/path','https://intranet.local/path','https://127.0.0.1/path',
  'https://192.168.0.1/','https://[::1]/','https://tooru.com:8080/',
  'https://user:secret@toorusolucoes.com.br','https://example.com with spaces',
  'https://toorusolucoes.com.br/'.padEnd(502,'a'),
 ])assert.equal(safeTooruContactUrl(url),false,url);
});

test('contato vem oculto e não publica endereço desabilitado, mesmo quando salvo',()=>{
 assert.deepEqual(EMPTY_TOORU_CONTACT,{enabled:false,url:''});
 assert.deepEqual(normalizeTooruContactSettings({enabled:false,url:''}),{enabled:false,url:''});
 assert.deepEqual(normalizeTooruContactSettings({enabled:true,url:' https://toorusolucoes.com.br '}),{enabled:true,url:'https://toorusolucoes.com.br'});
 assert.equal(normalizeTooruContactSettings({enabled:true,url:''}),null);
 assert.equal(normalizeTooruContactSettings({enabled:true,url:'http://tooru.com'}),null);
 assert.equal(normalizeTooruContactSettings({enabled:'true',url:'https://tooru.com'}),null);
 assert.equal(publicTooruContactUrl(0,'https://toorusolucoes.com.br'),null);
 assert.equal(publicTooruContactUrl(1,'http://toorusolucoes.com.br'),null);
 assert.equal(publicTooruContactUrl(1,'https://toorusolucoes.com.br'),'https://toorusolucoes.com.br');
 assert.deepEqual(parseTooruContactSettings(null,null),EMPTY_TOORU_CONTACT);
 assert.deepEqual(parseTooruContactSettings(0,'https://toorusolucoes.com.br'),{enabled:false,url:'https://toorusolucoes.com.br'});
});

test('API: apenas Admin MFA configura contato global com lock otimista e auditoria',()=>{
 const start=api.indexOf("if(p.startsWith('/api/v1/admin/')){");
 const stop=api.indexOf("if(m==='GET'&&p==='/api/v1/admin/system-status')",start);
 assert.ok(start>0&&stop>start);
 const block=api.slice(start,stop);
 assert.match(block,/const admin=await adminAuth\(req,db\)/);
 assert.match(block,/if\(m==='GET'&&p==='\/api\/v1\/admin\/tooru-contact'\)/);
 assert.match(block,/if\(m==='PUT'&&p==='\/api\/v1\/admin\/tooru-contact'\)/);
 assert.match(block,/normalizeTooruContactSettings\(body\.settings\)/);
 assert.match(block,/Number\.isSafeInteger\(version\)/);
 assert.match(block,/throttle\(db,'admin-tooru-contact-update'/);
 assert.match(block,/UPDATE tooru_contact_settings SET enabled=\?,url=\?,version=version\+1/);
 assert.match(block,/WHERE id=1 AND version=\?/);
 assert.match(block,/if\(changes\(results\[0\]\)!==1\)fail\(409,'TOORU_CONTACT_CONFLICT'\)/);
 assert.match(block,/TOORU_CONTACT_UPDATED/);
 assert.doesNotMatch(block,/RESTAURANT.*tooru_contact_settings/);
 const restaurantStart=api.indexOf("if(m==='GET'&&p==='/api/v1/restaurant/dashboard')");
 const restaurantEnd=api.indexOf("if(p.startsWith('/api/v1/admin/'))",restaurantStart);
 assert.ok(restaurantStart>0&&restaurantEnd>restaurantStart);
 assert.doesNotMatch(api.slice(restaurantStart,restaurantEnd),/tooru_contact_settings/);
});

test('GET público NFC: contato global é opcional e sai apenas após validação',()=>{
 const start=api.indexOf("if(m==='GET'&&matched){");
 const stop=api.indexOf("matched=p.match(/^\\/api\\/v1\\/public\\/tags",start);
 assert.ok(start>0&&stop>start);
 const block=api.slice(start,stop);
 assert.match(block,/LEFT JOIN tooru_contact_settings tc ON tc\.id=1/);
 assert.match(block,/tc\.enabled AS tooru_contact_enabled,tc\.url AS tooru_contact_url/);
 assert.match(block,/tooruContactUrl:publicTooruContactUrl\(tag\.tooru_contact_enabled,tag\.tooru_contact_url\)/);
 assert.doesNotMatch(block,/\/open|INSERT INTO|UPDATE /);
 assert.match(client,/tooruContactUrl\?:string\|null/);
 assert.match(client,/restaurant\.tooruContactUrl&&safeTooruContactUrl\(restaurant\.tooruContactUrl\)/);
 assert.match(client,/className="client-tooru-contact"/);
 assert.match(client,/target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"/);
 assert.match(client,/Fale conosco/);
 assert.match(client,/Orquestra Restaurante, uma experiência criada pela <strong>TOORU<\/strong>/);
 assert.match(css,/\.client-experience \.client-tooru-contact\{/);
 assert.match(css,/\.client-experience \.client-tooru-contact:focus-visible/);
});

test('Admin: editor global no início, evita sair com alterações e não impõe link padrão',()=>{
 assert.match(admin,/import \{AdminTooruContactEditor\} from '\.\/AdminTooruContactEditor'/);
 assert.match(admin,/!selected&&adminSection==='settings'/);
 assert.match(admin,/<AdminTooruContactEditor onDirtyChange=\{setTooruContactDirty\}\/>/);
 assert.match(admin,/tooruContactDirty&&!await askConfirm/);
 assert.match(editor,/\/admin\/tooru-contact/);
 assert.match(editor,/TOORU_CONTACT_CONFLICT/);
 assert.match(editor,/body:JSON\.stringify\(\{settings:\{enabled:draft\.enabled,url:draft\.url\.trim\(\)\},version\}\)/);
 assert.match(editor,/Exibir o botão “Fale conosco”/);
 assert.match(editor,/safeTooruContactUrl\(draft\.url\.trim\(\)\)/);
 assert.doesNotMatch(editor,/useState\('https:\/\/toorusolucoes\.com\.br'\)/);
});

test('Fale conosco exibe só texto, mas mantém alvo invisível de toque acessível',()=>{
 const anchor=client.indexOf('className="client-tooru-contact"');
 assert.ok(anchor>0);
 const footerLink=client.slice(anchor,client.indexOf('</a>',anchor));
 assert.match(footerLink,/Fale conosco/);
 assert.doesNotMatch(footerLink,/<ExternalLink|<svg|<icon/);
 assert.match(footerLink,/href=\{restaurant\.tooruContactUrl\}/);
 assert.match(footerLink,/target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"/);
 const styleStart=css.indexOf('.client-experience .client-tooru-contact{');
 const styleEnd=css.indexOf('}',styleStart);
 assert.ok(styleStart>0&&styleEnd>styleStart);
 const style=css.slice(styleStart,styleEnd);
 assert.match(style,/min-height:44px/);
 assert.match(style,/min-width:110px/);
 assert.match(style,/padding:12px 16px/);
 assert.match(style,/border:0/);
 assert.match(style,/background:transparent/);
 assert.match(style,/box-shadow:none/);
 assert.match(css,/\.client-experience \.client-tooru-contact:focus-visible\{[\s\S]*?outline:3px solid #fff/);
});
