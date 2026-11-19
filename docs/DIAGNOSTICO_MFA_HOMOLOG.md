# Diagnóstico MFA na homologação Cloudflare

## Sintoma

Após o login da senha, `POST /api/v1/admin/auth/mfa/verify` devolve
`SERVICE_UNAVAILABLE` e o `wrangler tail` registra
`API failure InvalidCharacterError`.

`InvalidCharacterError` pode surgir em `atob()` se a entrada não é Base64
válida. A conta de homologação foi provisionada com AES-256-GCM e chave
Base64URL de 43 caracteres gerada no computador do operador.
Um valor de segredo incorreto (e.g. incluindo aspas, texto extra, formato
incorreto) pode provocar esse erro.

## Alteração

`decryptTotp` valida formato sem imprimir bytes confidenciais:
- **MfaKeyFormatError**: o segredo `ADMIN_ENCRYPTION_KEY` não tem
  43 caracteres Base64URL que decodifiquem em 32 bytes;
- **MfaCiphertextFormatError**: o campo criptografado no D1 não tem
  formato esperado (IV de 12 bytes e ciphertext+tag de 48);
- **MfaKeyMismatchError**: formato correto, mas AES-GCM não pôde
  autenticar, tipicamente chave diferente da utilizada no provisionamento.
- Remove apenas whitespace periférico da chave para tolerar CR/LF de colagem.

O nome seguro do erro aparece no `wrangler tail`, sem divulgar nenhum
segredo. A resposta HTTP continua genérica.

## Procedimento de diagnóstico

1. `git pull --ff-only origin chore/homolog-cloudflare`
2. `npm.cmd run typecheck` e `npm.cmd test`
3. `npx.cmd wrangler deploy --config services/api/wrangler.homolog.toml`
4. `npx.cmd wrangler tail orquestra-homolog --format pretty`
5. Fazer uma tentativa de MFA e informar **somente a linha de erro**.

Se surgir **MfaKeyFormatError**, comparar a cópia **original** da
`TOORU_ADMIN_ENCRYPTION_KEY` em armazenamento seguro com o formato
Base64URL esperado (43 caracteres, sem aspas).
Se surgir **MfaKeyMismatchError**, recuperar a chave original do
primeiro provisionamento, jamais gerar outra. Trocar o segredo por uma
chave aleatória faria a cifra do TOTP permanecer indecifrável.
Se a chave original tiver sido perdida, exigir fluxo de recuperação
administrativa controlada e não copiar códigos ou segredos para chat.

Não executar novamente `provision-admin.mjs`, não inserir outro
administrador e não executar SQL de alteração do campo `totp_secret_enc`
sem procedimento de recuperação autenticado e auditado.
