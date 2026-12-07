import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DEFAULT_BRAND,validWelcomeSubtitle} from '../src/branding.ts';

const client=readFileSync(new URL('../../../apps/web/src/cliente/Cliente.tsx',import.meta.url),'utf8');
const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
const catalog=readFileSync(new URL('../src/adminCatalog.ts',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');
const workflow=readFileSync(new URL('../../../.github/workflows/deploy-homolog.yml',import.meta.url),'utf8');

test('A2: subtítulo NFC independente, validado e persistido somente pelo administrador',()=>{
 assert.equal(DEFAULT_BRAND.welcomeSubtitle,'Acesse nosso cardápio, chame o garçom ou peça a conta com facilidade.');
 assert.equal(validWelcomeSubtitle('Mensagem personalizada para a mesa'),true);
 assert.equal(validWelcomeSubtitle(''),true);
 assert.equal(validWelcomeSubtitle('  '),true);
 assert.equal(validWelcomeSubtitle('a'.repeat(181)),false);
 assert.equal(validWelcomeSubtitle(null),false);
 assert.ok(admin.includes("welcome_subtitle:string"));
 assert.ok(admin.includes("welcomeSubtitle:editWelcomeSubtitle"));
 assert.ok(admin.includes('welcome_subtitle:editWelcomeSubtitle.trim()'));
 assert.ok(admin.includes('value={editWelcomeSubtitle}'));
 assert.ok(admin.includes('maxLength={180}'));
 assert.ok(admin.includes('setEditWelcomeSubtitle(rest?.welcome_subtitle'));
 assert.ok(admin.includes('editWelcomeSubtitle!=='));
 assert.ok(admin.includes('editWelcomeSubtitle.trim()&&<p className="client-experience-lead"'));
 assert.ok(catalog.includes('r.welcome_subtitle'));
 assert.ok(api.includes("const subtitle=body.welcomeSubtitle===undefined?r.welcome_subtitle:body.welcomeSubtitle"));
 assert.ok(api.includes('!validWelcomeSubtitle(subtitle)'));
 assert.ok(api.includes('welcome_message=?,welcome_subtitle=?'));
 assert.ok(api.includes('welcomeSubtitle:tag.welcome_subtitle'));
});
test('A2: skeleton inicial sem estrutura errada, estados de erro reais, sem lista de solicitações',()=>{
 assert.ok(client.includes('const [initialLoading,setInitialLoading]=useState(true)'));
 assert.ok(client.includes('if(initialLoading)return'));
 assert.ok(client.includes('role="status" aria-live="polite" aria-label="Preparando atendimento do restaurante"'));
 assert.ok(client.includes('setInitialLoading(false)'));
 assert.ok(client.includes("if(!restaurant)return"));
 assert.ok(client.includes('window.location.reload()'));
 assert.ok(client.includes("await load();setInitialLoading(false)"));
 assert.ok(!client.includes('Suas solicitações'));
 assert.ok(!client.includes('client-experience-status-list'));
 assert.ok(client.includes('setRequests(result.requests)'));
 assert.ok(client.includes('tablePending.WAITER||hasPending'));
 assert.ok(client.includes('tablePending.BILL||hasPending'));
 assert.ok(client.includes('serviceStatusMessage(type,tablePending[type],hasPending(type),feedback[type])'));
 assert.ok(client.includes("onClick={()=>request('WAITER')}"));
 assert.ok(client.includes("onClick={toggleBill}"));assert.ok(client.includes("void request('BILL')"));
});
test('A2: vidro com fallback CSS, logo TOORU à esquerda e redução de movimento',()=>{
 assert.ok(css.includes('ORQUESTRA 3.7-A2'));
 assert.ok(css.includes('background:rgba(255,255,255,.76)'));
 assert.ok(css.includes('backdrop-filter:blur(21px) saturate(155%)'));
 assert.ok(css.includes('background:color-mix(in srgb,var(--restaurant-primary) 88%,transparent)'));
 assert.ok(css.includes('.client-experience .client-experience-footer{\n display:flex;align-items:center;justify-content:flex-start'));
 assert.ok(client.includes('<img src="/tooru-mark.svg" alt="" width={27} height={27}/>'));
 assert.ok(client.includes('Orquestra Restaurante, uma experiência criada pela <strong>TOORU</strong>'));
 assert.ok(css.includes('client-skeleton-action'));
 assert.ok(css.includes('clientSkeletonShimmer'));
 assert.ok(css.includes('@media(prefers-reduced-motion:reduce)'));
 assert.ok(css.includes('min-height:100svh'));
});
test('A2: migração remota somente em homologação antes de publicar o Worker',()=>{
 assert.ok(workflow.includes('npx wrangler d1 migrations apply orquestra-homolog-db --remote'));
 assert.ok(workflow.includes('database_id = "eb3fafcf-c853-40a1-8acb-38b5e9210284"'));
 assert.ok(workflow.indexOf('d1 migrations apply')<workflow.indexOf('npx wrangler deploy'));
 assert.ok(!workflow.includes('tooru-restaurantes-local --remote'));
});
