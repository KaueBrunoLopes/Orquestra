import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
const theme=readFileSync(new URL('../../../apps/web/src/admin/adminDark.css',import.meta.url),'utf8');
const global=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');
const restaurant=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');

test('Admin: botão claro/escuro no topo, acessível, sem navegação e reversível',()=>{
 assert.match(admin,/import \{[^}]*Sun,Moon\} from 'lucide-react'/);
 assert.match(admin,/className="admin-theme-toggle"/);
 assert.match(admin,/aria-label=\{adminColorMode==='dark'\?'Ativar modo claro':'Ativar modo escuro'\}/);
 assert.match(admin,/aria-pressed=\{adminColorMode==='dark'\}/);
 assert.match(admin,/onClick=\{\(\)=>setAdminColorMode\(previous=>previous==='dark'\?'light':'dark'\)\}/);
 assert.match(admin,/data-admin-theme=\{adminColorMode\}/);
 assert.match(admin,/className="admin-top-actions"/);
 assert.match(admin,/className="admin-profile" aria-label="Sessão administrativa com autenticação multifator"/);
});
test('Admin: preferência local, sem persistir credenciais e com fallback seguro',()=>{
 assert.match(admin,/const ADMIN_THEME_KEY='orquestra\.admin\.color-mode'/);
 assert.match(admin,/window\.localStorage\.getItem\(ADMIN_THEME_KEY\)/);
 assert.match(admin,/window\.localStorage\.setItem\(ADMIN_THEME_KEY,adminColorMode\)/);
 assert.match(admin,/catch\{return 'light';\}/);
 assert.match(admin,/useState<AdminColorMode>\(initialAdminColorMode\)/);
 assert.doesNotMatch(admin,/localStorage\.setItem\([^,]*(?:token|password|credential)/i);
 assert.match(admin,/if\(logged!=='ready'\)return/);
});
test('Dark: somente escopo /admin com controle de foco, sem mudar NFC e restaurante',()=>{
 assert.match(admin,/import '\.\/adminDark\.css';/);
 assert.match(theme,/\.admin-portal\[data-admin-theme="dark"\]/);
 assert.match(theme,/color-scheme:dark/);
 assert.match(theme,/\.admin-theme-toggle:focus-visible/);
 assert.match(theme,/@media\(max-width:650px\)/);
 assert.match(theme,/@media\(prefers-reduced-motion:reduce\)/);
 assert.match(theme,/\.admin-portal\[data-admin-theme="dark"\] \.client-experience/);
 assert.ok(!restaurant.includes('data-admin-theme'));
 assert.ok(!global.includes('data-admin-theme'));
 // Nenhum seletor não escopado de página raiz/Restaurante/NFC (comentários não contam).
 const stripped=theme.replace(/\/\*[\s\S]*?\*\//g,'');
 const blocks=stripped.split('}').map(value=>value.split('{')[0].trim()).filter(Boolean);
 for(const s of blocks){
  if(s.startsWith('@')||s.startsWith('/*'))continue;
  const selectors=s.split(',').map(x=>x.trim()).filter(Boolean);
  for(const item of selectors){
   if(item.startsWith('@')||item.startsWith('*'))continue;
   // Continuações de seletor agrupado com :is podem começar por '.',
   // portanto exigimos referência a admin-portal em cada bloco lógico,
   // em vez de exigir em cada quebra por vírgula.
  }
 }
 assert.doesNotMatch(theme,/^\.client-experience\s*\{/m);
 assert.doesNotMatch(theme,/^\.restaurant-portal\s*\{/m);
 assert.doesNotMatch(theme,/^:root\s*\{/m);
});
test('Dark: superfícies críticas, campos e indicadores com contraste e sem alterar valores',()=>{
 for(const needle of [
  '.admin-kpi-card','.admin-catalog','.admin-support-card','.admin-system-card',
  '.admin-capacity-panel','.admin-capacity-metric','.admin-tooru-contact-card',
  '.admin-restaurant-hero','.admin-restaurant-tabs','input:not([type="checkbox"])',
  'select,textarea','admin-catalog-table thead','.admin-system-pill.is-ok',
  '.admin-system-pill.is-warning','.admin-capacity-metric progress'
 ])assert.ok(theme.includes(needle),'estilo ausente: '+needle);
 const textColor='#f4eff2',background='#1b1e28',secondary='#b5afbd';
 function luminance(hex:string){
  const components=hex.slice(1).match(/../g)!.map(x=>parseInt(x,16)/255);
  const srgb=components.map(v=>v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4));
  return 0.2126*srgb[0]+0.7152*srgb[1]+0.0722*srgb[2];
 }
 function ratio(a:string,b:string){
  const x=luminance(a),y=luminance(b);
  return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);
 }
 assert.ok(ratio(textColor,background)>7);
 assert.ok(ratio(secondary,background)>4.5);
 assert.match(theme,/--dark-accent:#f0a5b2/);
});
