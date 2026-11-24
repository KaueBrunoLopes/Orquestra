#!/usr/bin/env bash
# VÉRTICE — Exportar e cifrar D1 de HOMOLOGAÇÃO, jamais restaurar/aplicar migração.
# Não imprime conteúdo, token, ID da conta, bookmark ou SQL. Executar apenas localmente
# por operador autorizado, em disco cifrado e com chave pública GPG já importada.
set -euo pipefail
umask 077

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONFIG="$ROOT/services/api/wrangler.homolog.toml"
DB="orquestra-homolog-db"
EXPECTED_ID="eb3fafcf-c853-40a1-8acb-38b5e9210284"
if [[ "${VERTICE_BACKUP_HOMOLOG_CONFIRM:-}" != "YES_HOMOLOG_ONLY" ]]; then
 echo "BLOQUEADO: confirme somente homologação em VERTICE_BACKUP_HOMOLOG_CONFIRM"; exit 2
fi
if [[ -z "${VERTICE_BACKUP_GPG_RECIPIENT:-}" || -z "${VERTICE_BACKUP_DIRECTORY:-}" ]]; then
 echo "BLOQUEADO: informe recipient GPG público e diretório privado do backup"; exit 2
fi
grep -Fxq 'name = "orquestra-homolog"' "$CONFIG"
grep -Fxq 'ENVIRONMENT = "homologation"' "$CONFIG"
grep -Fxq "database_name = \"$DB\"" "$CONFIG"
grep -Fxq "database_id = \"$EXPECTED_ID\"" "$CONFIG"
grep -Fxq 'APP_ORIGIN = "https://orquestra-homolog.kauenegeko.workers.dev"' "$CONFIG"
command -v gpg >/dev/null || { echo "BLOQUEADO: instale GnuPG"; exit 2; }
command -v node >/dev/null || { echo "BLOQUEADO: Node.js não instalado"; exit 2; }
command -v npx >/dev/null || { echo "BLOQUEADO: npm/npx não instalado"; exit 2; }
[[ -d "$VERTICE_BACKUP_DIRECTORY" ]] || { echo "BLOQUEADO: diretório de backup inexistente"; exit 2; }
OUTDIR="$(cd "$VERTICE_BACKUP_DIRECTORY" && pwd -P)"
case "$OUTDIR" in "$ROOT"|"$ROOT"/*|/tmp|/tmp/*)
 echo "BLOQUEADO: backup cifrado deve ficar FORA do repo e de /tmp"; exit 2;;
esac
# A chave pública deve estar importada previamente. Nunca colocar a chave privada no CI.
gpg --batch --list-keys "$VERTICE_BACKUP_GPG_RECIPIENT" >/dev/null 2>&1 ||
 { echo "BLOQUEADO: chave pública do destinatário não encontrada"; exit 2; }
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
NAME="vertice-homolog-d1-${TIMESTAMP}"
DEST="$OUTDIR/$NAME.sql.gpg"
[[ ! -e "$DEST" ]] || { echo "BLOQUEADO: arquivo já existe"; exit 2; }
# SQL transitorio fica no mesmo volume privado controlado pelo proprietario.
TEMP="$(mktemp -d "$OUTDIR/.vertice-export-XXXXXXXX")"
cleanup(){
 if [[ -f "$TEMP/d1.sql" ]]; then
  chmod 600 "$TEMP/d1.sql" || true
  rm -f "$TEMP/d1.sql"
 fi
 rmdir "$TEMP" 2>/dev/null || true
}
trap cleanup EXIT
cd "$ROOT"
# Export remoto APENAS LEITURA. A saída do comando nunca deve ir aos logs.
if ! npx --no-install wrangler d1 export "$DB" --remote --config "$CONFIG" --output="$TEMP/d1.sql" >/dev/null 2>&1; then
 echo "FALHA: export D1. Nenhum arquivo de backup foi publicado."; exit 1
fi
[[ -s "$TEMP/d1.sql" ]] || { echo "FALHA: export vazio"; exit 1; }
if ! gpg --batch --yes --trust-model always --recipient "$VERTICE_BACKUP_GPG_RECIPIENT" \
 --output "$DEST" --encrypt "$TEMP/d1.sql" >/dev/null 2>&1; then
 rm -f "$DEST"
 echo "FALHA: cifragem GPG. Nenhum backup em claro será preservado."; exit 1
fi
# Checksum DO ARQUIVO CIFRADO, sem registrar dados do D1.
(cd "$OUTDIR" && sha256sum "$NAME.sql.gpg" > "$NAME.sql.gpg.sha256")
echo "BACKUP CIFRADO CRIADO: $DEST"
echo "CHECKSUM: $DEST.sha256"
echo "AÇÃO PENDENTE: copiar para cofre/disco independente, testar descriptografia"
echo "e restaurar em base TOTALMENTE ISOLADA antes da primeira migração remota."
