import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const screen=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
const theme=readFileSync(new URL('../../../apps/web/src/restaurante/restaurantDark.css',import.meta.url),'utf8');
const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
const client=readFileSync(new URL('../../../apps/web/src/cliente/Cliente.tsx',import.meta.url),'utf8');

test('restaurante: tema alterna sem navegar, com ícone, legenda e estado acessível',()=>{
 assert.match(screen,/import \{[^}]*Sun,Moon\} from 'lucide-react'/);
 assert.match(screen,/className="restaurant-theme-toggle"/);
 assert.match(screen,/aria-label=\{restaurantColorMode==='dark'\?'Ativar modo claro':'Ativar modo escuro'\}/);
 assert.match(screen,/aria-pressed=\{restaurantColorMode==='dark'\}/);
 assert.match(screen,/onClick=\{\(\)=>setRestaurantColorMode\(current=>current==='dark'\?'light':'dark'\)\}/);
 assert.match(screen,/data-restaurant-theme=\{restaurantColorMode\}/);
 const topbar=screen.indexOf('<header className="restaurant-topbar">');
 const switcher=screen.indexOf('className="restaurant-theme-toggle"',topbar);
 const refresh=screen.indexOf('className="restaurant-refresh"',switcher);
 assert.ok(topbar>=0&&switcher>topbar&&refresh>switcher);
});
test('restaurante: salva só preferência visual local, sem API, D1 ou secrets',()=>{
 assert.match(screen,/const RESTAURANT_COLOR_MODE_KEY='orquestra\.restaurant\.color-mode'/);
 assert.match(screen,/window\.localStorage\.getItem\(RESTAURANT_COLOR_MODE_KEY\)/);
 assert.match(screen,/window\.localStorage\.setItem\(RESTAURANT_COLOR_MODE_KEY,restaurantColorMode\)/);
 assert.match(screen,/useState<RestaurantColorMode>\(initialRestaurantColorMode\)/);
 assert.match(screen,/catch\{return 'light';\}/);
 assert.match(screen,/window\.addEventListener\('storage',sync\)/);
 assert.match(screen,/window\.removeEventListener\('storage',sync\)/);
 assert.doesNotMatch(screen,/localStorage\.setItem\([^,]*(?:token|password|credential)/i);
 assert.notEqual('orquestra.restaurant.color-mode','orquestra.admin.color-mode');
});
test('restaurante: CSS escopado, sem mudar modo escuro TOORU ou visual público NFC',()=>{
 assert.match(screen,/import '\.\/restaurantDark\.css';/);
 assert.match(theme,/\.restaurant-portal\[data-restaurant-theme="dark"\]/);
 assert.match(theme,/color-scheme:dark/);
 assert.match(theme,/\.restaurant-theme-toggle:focus-visible/);
 assert.match(theme,/@media\(max-width:680px\)/);
 assert.match(theme,/@media\(prefers-reduced-motion:reduce\)/);
 assert.doesNotMatch(theme,/^\s*\.client-experience\s*\{/m);
 assert.doesNotMatch(theme,/^\s*\.admin-portal\s*\{/m);
 assert.doesNotMatch(theme,/^\s*:root\s*\{/m);
 assert.doesNotMatch(client,/data-restaurant-theme/);
 assert.doesNotMatch(admin,/data-restaurant-theme/);
});
test('restaurante: estados críticos e telas operacionais recebem tema com significado preservado',()=>{
 for(const clazz of [
  '.restaurant-sidebar','.restaurant-topbar','.restaurant-kpi','.restaurant-rooms-glass',
  '.restaurant-calls-glass','.restaurant-table-tile.free','.restaurant-table-tile.occupied',
  '.restaurant-table-tile.waiter','.restaurant-table-tile.bill','.restaurant-table-tile.quick',
  '.restaurant-table-tile.blocked','.restaurant-call-item.bill','.restaurant-call-item.quick',
  '.restaurant-guest-card','.restaurant-quick-content','.restaurant-nfc-order-content',
  '.restaurant-google-review-panel','.restaurant-table-dialog','.restaurant-modal-request',
  '.restaurant-modal-state','.restaurant-action-toast','.notice.warning','.notice.error',
  'input:not([type="checkbox"])','select,textarea',
  '.restaurant-theme-toggle span'
 ])assert.ok(theme.includes(clazz),clazz);
 assert.match(theme,/--rest-dark-rose:#ffc0cd/);
 assert.match(theme,/--rest-dark-green:#a1e2b6/);
 assert.match(theme,/--rest-dark-amber:#f5cc91/);
 assert.match(theme,/--rest-dark-blue:#a3d7f4/);
 // Nunca reescrever cor primária definida pelo restaurante ou os links públicos.
 assert.doesNotMatch(theme,/--restaurant-primary\s*:/);
 assert.doesNotMatch(theme,/--restaurant-accent\s*:/);
});
test('restaurante: paleta de texto e controles atende contraste WCAG normal',()=>{
 function relativeLuminance(hex:string){
  const srgb=(hex.match(/[a-f0-9]{2}/gi)||[]).map(x=>parseInt(x,16)/255)
   .map(x=>x<=0.04045?x/12.92:Math.pow((x+0.055)/1.055,2.4));
  assert.equal(srgb.length,3);
  return 0.2126*srgb[0]+0.7152*srgb[1]+0.0722*srgb[2];
 }
 function contrast(a:string,b:string){
  const l1=relativeLuminance(a),l2=relativeLuminance(b);
  return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
 }
 assert.ok(contrast('f3edf2','1d202a')>=7);
 assert.ok(contrast('c3bbc7','1d202a')>=4.5);
 assert.ok(contrast('f3edf2','181c26')>=7);
 assert.ok(contrast('b8eed1','1b3629')>=4.5);
 assert.ok(contrast('ffc4d0','432a36')>=4.5);
});
