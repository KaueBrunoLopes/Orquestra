import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
const admin=readFileSync(new URL('../../../apps/web/src/admin/Admin.tsx',import.meta.url),'utf8');
const catalog=readFileSync(new URL('../src/adminCatalog.ts',import.meta.url),'utf8');
const overview=readFileSync(new URL('../src/adminOverview.ts',import.meta.url),'utf8');
const migration=readFileSync(new URL('../../../database/migrations/0014_safe_archive.sql',import.meta.url),'utf8');

test('arquivo aditivo não contém comandos destrutivos nem altera chaves imutáveis',()=>{
 assert.match(migration,/ALTER TABLE restaurants ADD COLUMN archived_at TEXT/);
 assert.match(migration,/ALTER TABLE tables ADD COLUMN archived_at TEXT/);
 assert.match(migration,/ALTER TABLE tables ADD COLUMN archived_label TEXT/);
 assert.doesNotMatch(migration,/\bDROP\s+TABLE\b|\bDELETE\s+FROM\b/i);
 assert.match(api,/archived_label=label/);
 assert.match(api,/label=\?,archived_label=label,archived_at=\?/);
 assert.match(api,/__archived__/);
 assert.match(api,/retired_at=\?/);
});

test('arquivamento exige MFA, identidade exata, suspensão e checagem de concorrência',()=>{
 const guard=api.indexOf("if(p.startsWith('/api/v1/admin/'))");
 const auth=api.indexOf('const admin=await adminAuth(req,db)',guard);
 const restaurant=api.indexOf("RESTAURANT_MUST_BE_SUSPENDED",auth);
 const table=api.indexOf("TABLE_ARCHIVE_CONFLICT",auth);
 assert.ok(auth>guard&&restaurant>auth&&table>auth);
 assert.match(api,/typeof body.confirmSlug!=='string'\|\|body.confirmSlug!==rest.slug/);
 assert.match(api,/typeof body.confirmLabel!=='string'\|\|body.confirmLabel!==table.label/);
 assert.match(api,/status='SUSPENDED' AND archived_at IS NULL/);
 assert.match(api,/if\(changes\(results\[0\]\)!==1\)fail\(409,'RESTAURANT_ARCHIVE_CONFLICT'\)/);
 assert.match(api,/if\(changes\(results\[0\]\)!==1\)fail\(409,'TABLE_ARCHIVE_CONFLICT'\)/);
 assert.match(api,/closeTableStatements\(db,table.restaurant_id,table.id,'TABLE_ARCHIVED'/);
});

test('URLs NFC são revogadas sem reutilizar identidade nem cruzar restaurantes',()=>{
 assert.match(api,/oldTagUrlsRevoked:true/);
 assert.match(api,/slugReserved:true/);
 assert.match(api,/WHERE restaurant_id=\? AND table_id=\? AND retired_at IS NULL AND EXISTS/);
 assert.match(api,/JOIN restaurants r ON r.id=t.restaurant_id/); // Leitura tenant no Worker.
 assert.match(api,/r.archived_at IS NULL/);
 assert.match(api,/t.archived_at IS NULL/);
});

test('Admin apresenta ações separadas com confirmação digitada e filtro de arquivados',()=>{
 assert.match(admin,/Excluir mesa/);
 assert.match(admin,/Excluir restaurante/);
 assert.match(admin,/typed!==table.label/);
 assert.match(admin,/typed!==current.slug/);
 assert.match(admin,/disabled=\{busy\|\|current\?\.status!=='SUSPENDED'\}/);
 assert.match(admin,/aria-label=\{"Excluir mesa "\+table.label\}/);
 assert.match(admin,/archiveRestaurant\(\)/);
 assert.match(admin,/archiveTable\(table\)/);
 assert.match(catalog,/AND r.archived_at IS NULL/);
 assert.match(catalog,/t.archived_at IS NULL/);
 assert.match(overview,/FROM restaurants WHERE archived_at IS NULL/);
 assert.match(overview,/t.archived_at IS NULL/);
});
