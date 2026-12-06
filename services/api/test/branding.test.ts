import test from 'node:test';
import assert from 'node:assert/strict';
import {contrastRatio,lowContrastOnWhite,normalizedColor,validBrandColors,validBrandUrl,validTimezone,validWelcomeMessage,DEFAULT_BRAND} from '../src/branding.ts';

test('cores padrão passam contraste WCAG AA',()=>{
 assert.ok(validBrandColors(DEFAULT_BRAND.primaryColor,DEFAULT_BRAND.accentColor));
 assert.ok(contrastRatio(DEFAULT_BRAND.primaryColor,'#FFFFFF')>=4.5);
});
test('escolha de cor livre (06/12/2026): só o formato HEX é exigido; contraste é aviso',()=>{
 assert.equal(normalizedColor('#aa003f'),'#AA003F');
 assert.equal(normalizedColor('red'),null);
 assert.equal(normalizedColor('#FFFF'),null);
 assert.equal(validBrandColors('#FFFFFF','#000000'),true);
 assert.equal(validBrandColors('#FFE600','#FFFFFF'),true);
 assert.equal(validBrandColors(null,'#000000'),false);
 assert.equal(lowContrastOnWhite('#FFE600'),true);
 assert.equal(lowContrastOnWhite(DEFAULT_BRAND.primaryColor),false);
});
test('URLs de imagem e cardápio exigem HTTPS sem credenciais',()=>{
 assert.ok(validBrandUrl(null));assert.ok(validBrandUrl('https://example.org/logo.webp'));
 for(const url of ['javascript:alert(1)','http://example.org/test','https://user:pass@example.org/test','https://example.org/logo.png#frag','data:image/svg+xml;base64,AA']){
  assert.equal(validBrandUrl(url),false,url);
 }
 assert.equal(validBrandUrl('https://example.org/'+'a'.repeat(2300)),false);
});
test('mensagem e fuso horário validados',()=>{
 assert.ok(validWelcomeMessage('Seja bem-vindo ao restaurante!'));
 assert.equal(validWelcomeMessage(' '),false);
 assert.equal(validWelcomeMessage('A'.repeat(121)),false);
 assert.ok(validTimezone('America/Campo_Grande'));
 assert.equal(validTimezone('Brasil/NaoExiste'),false);
});
test('Admin mostra aviso de contraste sem bloquear (06/12/2026)',async()=>{
 const {readFileSync}=await import('node:fs');
 const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
 assert.match(admin,/\{lowContrastOnWhite\(editPrimary\)&&<p className="hint branding-contrast-warning" role="status">/);
 assert.match(admin,/Você pode salvar assim mesmo\./);
 assert.doesNotMatch(admin,/O servidor valida isso antes de salvar/);
});
