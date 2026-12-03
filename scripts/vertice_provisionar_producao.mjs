#!/usr/bin/env node
/**
 * Vértice — provisionamento da PRODUÇÃO (uso único, no computador do proprietário).
 *
 * Roda a partir de um clone do repositório na branch main, com `npx wrangler login` já feito.
 * Windows/PowerShell:   cd $HOME\vertice-producao ; node scripts/vertice_provisionar_producao.mjs
 *
 * O que faz, nesta ordem, parando no primeiro erro:
 *  1. Confere a conta Cloudflare e a configuração services/api/wrangler.production.toml.
 *  2. Banco D1 `vertice-producao-db`: usa o existente ou cria um novo (gratuito). Nunca apaga.
 *  3. Aplica as migrações no D1 de produção (banco novo ou já no prefixo; nunca restaura).
 *  4. Gera o build e publica o Worker `vertice-producao` no domínio definitivo.
 *  5. Chaves do Worker: cria SÓ as que faltam (ADMIN_ENCRYPTION_KEY, CUSTOMER_DATA_KEY,
 *     STAFF_PIN_PEPPER, STAFF_MFA_ENCRYPTION_KEY). Nunca substitui chave existente.
 *     As novas são gravadas em %USERPROFILE%\vertice-producao-chaves.txt para o cofre de senhas.
 *  6. Primeiro administrador TOORU (se ainda não houver): pede e-mail e senha no terminal,
 *     mostra o segredo TOTP e os códigos de recuperação UMA vez. Nada é enviado ao chat.
 *  7. Smoke: /api/v1/health no domínio definitivo.
 * Ao final imprime o ID do D1 (não é segredo) para registrar no repositório.
 */
import {execFileSync, spawnSync} from 'node:child_process';
import {randomBytes, randomUUID, webcrypto} from 'node:crypto';
import {readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir, homedir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';

const CONFIG = 'services/api/wrangler.production.toml';
const WORKER = 'vertice-producao';
const DB = 'vertice-producao-db';
const PLACEHOLDER = '00000000-0000-4000-8000-00000000d1b0';
const isWin = process.platform === 'win32';
const NPX = isWin ? 'npx.cmd' : 'npx';

const step = (n, text) => console.log(`\n[${n}/7] ${text}`);
const die = (text) => { console.error(`\nPAROU: ${text}\nNada foi apagado. Mande esta mensagem ao Claude.`); process.exit(1); };
// No Windows o npx.cmd passa pelo cmd.exe: argumentos com espaço ou símbolos vão entre aspas.
const winQuote = (a) => (/[\s"*()&|<>^]/.test(a) ? '"' + a.replaceAll('"', '\\"') + '"' : a);
const wrangler = (args, opts = {}) => {
  const r = spawnSync(NPX, ['--yes', 'wrangler', ...(isWin ? args.map(winQuote) : args)], {encoding: 'utf8', shell: isWin, input: opts.input, env: {...process.env, WRANGLER_SEND_METRICS: 'false'}});
  if (r.status !== 0 && !opts.allowFail) die(`wrangler ${args.slice(0, 3).join(' ')} falhou:\n${(r.stderr || r.stdout || '').slice(-1500)}`);
  return r;
};
const ask = (q, hidden = false) => new Promise((resolve) => {
  const rl = createInterface({input: process.stdin, output: process.stdout, terminal: true});
  if (hidden) rl._writeToOutput = (s) => { if (s.includes(q)) process.stdout.write(s); };
  rl.question(q, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a.trim()); });
});

// 1. Conferências
step(1, 'Conferindo conta e configuração');
if (!existsSync(CONFIG)) die('rode este script de dentro da pasta do repositório (branch main).');
let config = readFileSync(CONFIG, 'utf8');
for (const line of [`name = "${WORKER}"`, `database_name = "${DB}"`, 'ENVIRONMENT = "production"'])
  if (!config.includes(line)) die(`configuração de produção inesperada (falta ${line}).`);
const domain = (config.match(/^APP_ORIGIN = "https:\/\/([^"]+)"/m) || [])[1];
if (!domain || domain.endsWith('.invalid')) die('domínio definitivo ainda não configurado no arquivo de produção.');
const who = wrangler(['whoami']).stdout;
if (!/Kauenegeko/i.test(who)) die('a sessão do wrangler não é a conta da TOORU (Kauenegeko). Rode: npx.cmd wrangler login');
console.log(`Conta conferida. Domínio: https://${domain}`);

// 2. D1
step(2, `Banco ${DB}`);
const list = JSON.parse(wrangler(['d1', 'list', '--json']).stdout || '[]');
let db = list.find((d) => d.name === DB);
if (!db) {
  wrangler(['d1', 'create', DB]);
  db = JSON.parse(wrangler(['d1', 'list', '--json']).stdout || '[]').find((d) => d.name === DB);
  if (!db) die('o banco foi criado mas não apareceu na lista.');
  console.log('Banco criado.');
} else console.log('Banco já existia: será reutilizado, sem apagar nada.');
const dbId = db.uuid || db.id;
if (!/^[0-9a-f-]{36}$/.test(dbId)) die('ID do banco inválido.');
if (config.includes(PLACEHOLDER)) { config = config.replace(PLACEHOLDER, dbId); writeFileSync(CONFIG, config); }
else if (!config.includes(`database_id = "${dbId}"`)) die('o ID do banco no arquivo é diferente do banco existente. Não vou continuar.');

// 3. Migrações
step(3, 'Aplicando migrações no D1 de produção');
wrangler(['d1', 'migrations', 'apply', DB, '--remote', '--config', CONFIG], {input: 'y\n'});
console.log('Migrações aplicadas.');

// 4. Build e deploy
step(4, 'Gerando o build e publicando o Worker de produção');
execFileSync(isWin ? 'npm.cmd' : 'npm', ['ci', '--no-audit', '--no-fund'], {stdio: 'inherit', shell: isWin});
execFileSync(isWin ? 'npm.cmd' : 'npm', ['run', 'build', '-w', 'apps/web'], {stdio: 'inherit', shell: isWin});
wrangler(['deploy', '--config', CONFIG]);
console.log('Worker publicado.');

// 5. Chaves
step(5, 'Chaves do Worker (só as que faltam)');
const existing = new Set(JSON.parse(wrangler(['secret', 'list', '--name', WORKER, '--format', 'json'], {allowFail: true}).stdout || '[]').map((s) => s.name));
const b64url = (n) => randomBytes(n).toString('base64url');
const wanted = {ADMIN_ENCRYPTION_KEY: b64url(32), CUSTOMER_DATA_KEY: b64url(32), STAFF_PIN_PEPPER: b64url(48), STAFF_MFA_ENCRYPTION_KEY: b64url(32)};
const created = [];
for (const [name, value] of Object.entries(wanted)) {
  if (existing.has(name)) { console.log(`${name}: já existe, mantida.`); continue; }
  wrangler(['secret', 'put', name, '--name', WORKER], {input: value});
  created.push(`${name}=${value}`);
  console.log(`${name}: criada.`);
}
const keyFile = join(homedir(), 'vertice-producao-chaves.txt');
if (created.length) {
  writeFileSync(keyFile, `# Vértice PRODUÇÃO — chaves do Worker ${WORKER}. Guarde no cofre de senhas e apague este arquivo.\n# NUNCA envie no chat. Não gire STAFF_MFA_ENCRYPTION_KEY nem ADMIN_ENCRYPTION_KEY sem procedimento.\n${created.join('\n')}\n`, {mode: 0o600, flag: 'a'});
  console.log(`Cópia das chaves novas: ${keyFile}`);
}
// Retomada: se a chave já existia, usa a cópia guardada por uma execução anterior deste script.
const savedAdmin = existsSync(keyFile) ? (readFileSync(keyFile, 'utf8').match(/^ADMIN_ENCRYPTION_KEY=(\S+)$/m) || [])[1] : undefined;
const adminCreated = created.some((l) => l.startsWith('ADMIN_ENCRYPTION_KEY='));
const adminKey = adminCreated ? wanted.ADMIN_ENCRYPTION_KEY : savedAdmin;

// 6. Primeiro administrador
step(6, 'Primeiro administrador TOORU');
const count = wrangler(['d1', 'execute', DB, '--remote', '--config', CONFIG, '--json', '--command', 'SELECT count(*) AS n FROM admin_accounts']).stdout;
const n = Number((JSON.parse(count)[0]?.results?.[0] || {}).n ?? -1);
if (n > 0) console.log('Já existe administrador: nada feito.');
else if (!adminKey || Buffer.from(adminKey, 'base64url').length !== 32) die(`não há administrador, e a chave ADMIN_ENCRYPTION_KEY já existia sem cópia em ${keyFile}. Fale com o Claude.`);
else {
  const email = (await ask('E-mail do administrador TOORU: ')).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) die('e-mail inválido.');
  const password = await ask('Senha (mín. 14 caracteres, não aparece na tela): ', true);
  if (password.length < 14 || password !== await ask('Repita a senha: ', true)) die('senha curta ou diferente.');
  const enc = new TextEncoder(), b64 = (x) => Buffer.from(x).toString('base64url'), quote = (s) => "'" + String(s).replaceAll("'", "''") + "'";
  const base32 = (bytes) => { const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, buf = 0, out = ''; for (const b of bytes) { buf = (buf << 8) | b; bits += 8; while (bits >= 5) { bits -= 5; out += a[(buf >>> bits) & 31]; } } if (bits) out += a[(buf << (5 - bits)) & 31]; return out; };
  const salt = randomBytes(16), iterations = 100000;
  const pk = await webcrypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await webcrypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt, iterations}, pk, 256));
  const secret = base32(randomBytes(20)), iv = randomBytes(12);
  const ck = await webcrypto.subtle.importKey('raw', Buffer.from(adminKey, 'base64url'), 'AES-GCM', false, ['encrypt']);
  const cipher = await webcrypto.subtle.encrypt({name: 'AES-GCM', iv}, ck, enc.encode(secret));
  const id = `adm_${randomUUID()}`;
  const codes = Array.from({length: 10}, () => randomBytes(12).toString('hex').toUpperCase());
  const lines = [`INSERT INTO admin_accounts(id,email_normalized,password_hash,status,totp_secret_enc,created_at) VALUES(${[id, email, `pbkdf2-sha256:${iterations}:${b64(salt)}:${b64(bits)}`, 'ACTIVE', `${b64(iv)}.${b64(Buffer.from(cipher))}`, new Date().toISOString()].map(quote).join(',')});`];
  for (const code of codes) lines.push(`INSERT INTO admin_recovery_codes(admin_id,code_digest) VALUES(${quote(id)},${quote(Buffer.from(await webcrypto.subtle.digest('SHA-256', enc.encode(code))).toString('hex'))});`);
  const dir = mkdtempSync(join(tmpdir(), 'vertice-admin-'));
  const file = join(dir, 'admin.sql');
  try {
    writeFileSync(file, lines.join('\n') + '\n', {mode: 0o600});
    wrangler(['d1', 'execute', DB, '--remote', '--config', CONFIG, '--file', file], {input: 'y\n'});
  } finally { rmSync(dir, {recursive: true, force: true}); }
  console.log('\nAdministrador criado. Cadastre no app autenticador (Google Authenticator, Authy etc.):');
  console.log(`  Conta: TOORU Vértice (${email})\n  Chave: ${secret}\n  Link:  otpauth://totp/TOORU%20V%C3%A9rtice:${encodeURIComponent(email)}?secret=${secret}&issuer=TOORU`);
  console.log('Códigos de recuperação (uso único; guarde offline, NÃO envie a ninguém):');
  for (const code of codes) console.log('  ' + code.match(/.{1,6}/g).join('-'));
}

// 7. Smoke
step(7, 'Conferindo o site no ar');
try {
  const res = await fetch(`https://${domain}/api/v1/health`);
  const body = await res.json();
  if (!res.ok || body.mode !== 'production') die(`health respondeu ${res.status} ${JSON.stringify(body)}`);
  console.log('Produção respondendo: modo production.');
} catch (e) { console.log(`Aviso: o domínio ainda não respondeu (${e.message}). Pode levar alguns minutos para o certificado ficar pronto.`); }

console.log(`\nPRONTO. Mande ao Claude só esta linha (não é segredo):\nD1_PRODUCAO_ID=${dbId}`);
