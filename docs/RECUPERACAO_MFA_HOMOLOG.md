# Recuperar o MFA inicial (somente homologacao)

O administrador existente em D1 tem o TOTP cifrado com uma chave do bootstrap
anterior. Se o segredo original Base32 nao foi salvo e a chave AES original nao
pode ser recuperada, nao se deve adivinhar nem gerar outro administrador.

Este script gera em sua maquina:
- .wrangler/mfa-recovery/admin-mfa-private.local.txt (chave para autenticador, chave AES, 10 codigos de recuperacao)
- .wrangler/mfa-recovery/admin-mfa-secret.local.json (somente a chave para Wrangler secret bulk)
- .wrangler/mfa-recovery/admin-mfa-reset.local.sql (ALTERA exclusivamente MFA e codigos de recuperacao do administrador existente; revoga sessoes)

Os 3 arquivos estao sob .wrangler/ e sao ignorados pelo Git; em Windows
o mode 0600 pode nao limitar acesso, por isso nao compartilhar a pasta, nao
gravar no OneDrive e remover os arquivos apos confirmacao.
D1 nao aceita BEGIN TRANSACTION e COMMIT explicitos: Wrangler/D1 gerencia transacoes.

## Ordem correta
1. \`git pull --ff-only origin chore/homolog-cloudflare\`
2. PowerShell: \`$env:TOORU_ADMIN_EMAIL = Read-Host "E-mail do administrador existente"\`
3. \`node scripts/reset-admin-mfa-homolog.mjs\`
4. \`notepad .wrangler\mfa-recovery\admin-mfa-private.local.txt\`
5. Cadastrar **a chave Base32 de 32 caracteres** no Google Authenticator:
   + > Inserir chave de configuracao; nome Orquestra TOORU; baseada em tempo.
   Guardar a chave AES e os 10 codigos de recuperacao no gerenciador de senhas.
   **Nao use a chave AES de 43 caracteres no autenticador**.
6. \`npx.cmd wrangler secret bulk .wrangler/mfa-recovery/admin-mfa-secret.local.json --config services/api/wrangler.homolog.toml\`
   Isso atualiza o segredo **do Worker de homologacao** e cria versao.
7. \`npx.cmd wrangler d1 execute orquestra-homolog-db --remote --config services/api/wrangler.homolog.toml --file .wrangler/mfa-recovery/admin-mfa-reset.local.sql\`
   Esse comando atualiza o TOTP no banco **de homologacao**; ainda nao se
   trata de um fluxo self-service de recuperacao de clientes.
8. Verificar sem exibir valores confidenciais:
   \`npx.cmd wrangler d1 execute orquestra-homolog-db --remote --config services/api/wrangler.homolog.toml --command "SELECT COUNT(*) AS total FROM admin_accounts WHERE status='ACTIVE' AND length(totp_secret_enc)=81 AND instr(totp_secret_enc,'.')=17 AND totp_last_step=-1;"\`
   Esperado 1. Conferir que o deployment mais recente contem
   fix de diagnostico do MFA; se nao, \`npx.cmd wrangler deploy --config services/api/wrangler.homolog.toml\`.
9. Entrar no portal e verificar codigo TOTP.
10. **Somente depois de confirmar credenciais salvas em gerenciador de senhas**:
   \`Remove-Item -Recurse -Force .wrangler\mfa-recovery\`
   \`Remove-Item Env:\TOORU_ADMIN_EMAIL -ErrorAction SilentlyContinue\`.

Se houver qualquer erro, **nao** repetir o gerador, nem publicar ou copiar
arquivos/segredos no chat. Acompanhar apenas mensagens sanitizadas no Wrangler.
Nao tocar main, TOORU_LP ou dados de producao.
