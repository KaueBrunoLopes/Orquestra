// Backup independente e criptografado (etapa 10, DEC-076/077/135).
// Formato do arquivo: "TOORUBK1" | sal (16) | IV (12) | etiqueta GCM (16) | conteúdo cifrado (AES-256-GCM).
// A chave vem da frase secreta (scrypt N=2^15, r=8, p=1). A frase só vem da variável BACKUP_PASSPHRASE (secret do
// GitHub ou do ambiente), nunca de argumento de linha de comando nem do repositório.
//
// Uso:
//   BACKUP_PASSPHRASE=… node --experimental-strip-types scripts/backup-crypto.ts encrypt <dump.sql> <saida.enc>
//     → grava <saida.enc> e <saida.enc>.manifest.json (somas SHA-256, tamanho, linhas por tabela)
//   BACKUP_PASSPHRASE=… node --experimental-strip-types scripts/backup-crypto.ts decrypt <entrada.enc> <dump.sql>
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";

const MAGIC = Buffer.from("TOORUBK1", "ascii");
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const MIN_PASSPHRASE = 20;

export interface Manifest {
  format: "TOORUBK1";
  file: string;
  createdAt: string;
  plainBytes: number;
  plainSha256: string;
  encryptedSha256: string;
  // Linhas exportadas por tabela (uma instrução INSERT por linha no formato do wrangler d1 export).
  rows: Record<string, number>;
}

export const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

function key(passphrase: string, salt: Buffer): Buffer {
  if (passphrase.length < MIN_PASSPHRASE) throw new Error(`a frase secreta precisa de ao menos ${MIN_PASSPHRASE} caracteres`);
  return scryptSync(passphrase, salt, 32, SCRYPT);
}

export function encryptBackup(plain: Uint8Array, passphrase: string): Buffer {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(passphrase, salt), iv);
  cipher.setAAD(MAGIC);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}

// Falha (lança erro) com frase errada ou com qualquer byte alterado.
export function decryptBackup(data: Uint8Array, passphrase: string): Buffer {
  const buf = Buffer.from(data);
  if (buf.length < 52 || !buf.subarray(0, 8).equals(MAGIC)) throw new Error("arquivo não é um backup TOORUBK1");
  const salt = buf.subarray(8, 24), iv = buf.subarray(24, 36), tag = buf.subarray(36, 52);
  const decipher = createDecipheriv("aes-256-gcm", key(passphrase, salt), iv);
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(buf.subarray(52)), decipher.final()]);
  } catch {
    throw new Error("backup alterado ou frase secreta incorreta");
  }
}

export function rowsPerTable(sql: string): Record<string, number> {
  const rows: Record<string, number> = {};
  for (const line of sql.split("\n")) {
    const m = /^INSERT INTO "([^"]+)"/.exec(line);
    if (m) rows[m[1]!] = (rows[m[1]!] ?? 0) + 1;
  }
  return rows;
}

export function manifestFor(plain: Uint8Array, encrypted: Uint8Array, file: string, now = new Date()): Manifest {
  return {
    format: "TOORUBK1", file, createdAt: now.toISOString(), plainBytes: plain.length,
    plainSha256: sha256(plain), encryptedSha256: sha256(encrypted), rows: rowsPerTable(Buffer.from(plain).toString("utf8")),
  };
}

function passphrase(): string {
  const p = process.env.BACKUP_PASSPHRASE;
  if (!p) throw new Error("defina BACKUP_PASSPHRASE");
  return p;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, input, output] = process.argv.slice(2);
  if (!input || !output || (cmd !== "encrypt" && cmd !== "decrypt")) {
    console.error("uso: backup-crypto.ts encrypt|decrypt <entrada> <saida>");
    process.exit(2);
  }
  if (cmd === "encrypt") {
    const plain = readFileSync(input);
    const enc = encryptBackup(plain, passphrase());
    writeFileSync(output, enc);
    writeFileSync(`${output}.manifest.json`, JSON.stringify(manifestFor(plain, enc, basename(output)), null, 2));
    console.log(`backup criptografado: ${output} (${enc.length} bytes)`);
  } else {
    writeFileSync(output, decryptBackup(readFileSync(input), passphrase()));
    console.log(`backup decifrado: ${output}`);
  }
}
