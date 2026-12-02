// Restauração isolada com conferência (etapa 10, DEC-076/083): confere a soma SHA-256 do arquivo, decifra, confere a
// soma do conteúdo, importa num banco D1 local NOVO, numa pasta temporária própria (nunca no banco de uso), com o
// mesmo comando de importação do wrangler, e compara as linhas de cada tabela com o manifesto. Também confere chaves
// estrangeiras e as migrações aplicadas. Não toca em banco remoto.
//
// Uso: BACKUP_PASSPHRASE=… node --experimental-strip-types scripts/restore-check.ts <backup.enc> [<manifesto.json>]
// Sai com código 1 se algo não conferir; imprime o relatório em JSON.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { getPlatformProxy } from "wrangler";
import { decryptBackup, sha256, type Manifest } from "./backup-crypto.ts";

export interface RestoreReport {
  ok: boolean;
  problems: string[];
  rows: Record<string, number>;
  foreignKeyViolations: number | null;
  migrations: { applied: string[]; expected: string[] };
}

const MIGRATIONS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../database/migrations");

function wranglerBin(): string {
  return join(dirname(createRequire(import.meta.url).resolve("wrangler/package.json")), "bin", "wrangler.js");
}

export async function restoreCheck(encrypted: Uint8Array, manifest: Manifest, passphrase: string, inspect?: (db: D1Database) => Promise<void>, expectedCount?: number): Promise<RestoreReport> {
  const problems: string[] = [];
  const report: RestoreReport = { ok: false, problems, rows: {}, foreignKeyViolations: null, migrations: { applied: [], expected: [] } };
  if (manifest.format !== "TOORUBK1" || sha256(encrypted) !== manifest.encryptedSha256) { problems.push("soma SHA-256 do arquivo não confere com o manifesto"); return report; }
  let plain: Buffer;
  try { plain = decryptBackup(encrypted, passphrase); } catch (e) { problems.push(String((e as Error).message)); return report; }
  if (plain.length !== manifest.plainBytes || sha256(plain) !== manifest.plainSha256) { problems.push("soma SHA-256 do conteúdo não confere com o manifesto"); return report; }

  const dir = mkdtempSync(join(tmpdir(), "tooru-restore-"));
  try {
    const config = join(dir, "wrangler.toml");
    writeFileSync(config, [
      'name = "tooru-restore-check"', 'compatibility_date = "2026-11-25"', "[[d1_databases]]", 'binding = "DB"',
      'database_name = "restore-check"', 'database_id = "00000000-0000-0000-0000-000000000099"', "",
    ].join("\n"));
    const dump = join(dir, "dump.sql");
    writeFileSync(dump, plain);
    const run = spawnSync(process.execPath, [wranglerBin(), "d1", "execute", "restore-check", "--local", "--config", config, "--file", dump, "--yes"], {
      encoding: "utf8", env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" },
    });
    if (run.status !== 0) { problems.push(`importação falhou: ${(run.stderr || run.stdout).trim().split("\n").slice(-3).join(" ")}`); return report; }

    const proxy = await getPlatformProxy<{ DB: D1Database }>({ configPath: config, persist: { path: join(dir, ".wrangler", "state", "v3") } });
    try {
      const db = proxy.env.DB;
      const tables = (await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all<{ name: string }>()).results.map(t => t.name);
      for (const t of tables) report.rows[t] = (await db.prepare(`SELECT count(*) AS n FROM "${t.replace(/"/g, '""')}"`).first<{ n: number }>())!.n;
      // Tabelas internas (sqlite_sequence e afins) são recriadas pelo próprio banco: fora da comparação.
      for (const t of new Set([...Object.keys(manifest.rows), ...tables])) {
        if (t.startsWith("sqlite_") || t.startsWith("_cf_")) continue;
        const expected = manifest.rows[t] ?? 0, got = report.rows[t];
        if (got === undefined) problems.push(`tabela ausente após restaurar: ${t}`);
        else if (got !== expected) problems.push(`linhas diferentes em ${t}: manifesto ${expected}, restaurado ${got}`);
      }
      try {
        report.foreignKeyViolations = (await db.prepare("PRAGMA foreign_key_check").all()).results.length;
        if (report.foreignKeyViolations > 0) problems.push(`${report.foreignKeyViolations} violação(ões) de chave estrangeira`);
      } catch { problems.push("PRAGMA foreign_key_check indisponível"); }
      const available = readdirSync(MIGRATIONS_DIR).filter(f => f.endsWith(".sql")).sort();
      if (expectedCount !== undefined && (!Number.isSafeInteger(expectedCount) || expectedCount < 15 || expectedCount > available.length)) throw new Error("prefixo inválido");
      report.migrations.expected = available.slice(0, expectedCount ?? available.length);
      if (tables.includes("d1_migrations")) {
        report.migrations.applied = (await db.prepare("SELECT name FROM d1_migrations ORDER BY id").all<{ name: string }>()).results.map(m => m.name);
        if (JSON.stringify(report.migrations.applied) !== JSON.stringify(report.migrations.expected)) problems.push("histórico de migrações divergente do prefixo esperado");
      } else {
        problems.push("tabela d1_migrations ausente: não é um backup do banco do sistema");
      }
      if (!problems.length && inspect) await inspect(db);
    } finally {
      await proxy.dispose();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  report.ok = problems.length === 0;
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [encPath, manifestPath, count, reportPath] = process.argv.slice(2);
  if (!encPath) { console.error("uso: restore-check.ts <backup.enc> [<manifesto.json>]"); process.exit(2); }
  const pass = process.env.BACKUP_PASSPHRASE;
  if (!pass) { console.error("defina BACKUP_PASSPHRASE"); process.exit(2); }
  const manifest = JSON.parse(readFileSync(manifestPath ?? `${encPath}.manifest.json`, "utf8")) as Manifest;
  const report = await restoreCheck(readFileSync(encPath), manifest, pass, undefined, count === undefined ? undefined : Number(count));
  if (reportPath) writeFileSync(reportPath, JSON.stringify(report, null, 2));
  else console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}
