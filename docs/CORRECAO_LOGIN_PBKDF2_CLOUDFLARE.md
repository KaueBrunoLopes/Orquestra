# Correcao de login na homologacao Cloudflare — PBKDF2

## Sintoma confirmado

`POST /api/v1/admin/auth/login` devolveu erro genérico `SERVICE_UNAVAILABLE`,
e `wrangler tail` registrou `API failure NotSupportedError`.
O bootstrap anterior e `hashPassword` utilizavam **310.000 iteracoes de PBKDF2-SHA256**;
o runtime Cloudflare Workers limita a **100.000 por chamada**, lançando
`NotSupportedError` acima desse teto.

## Correcoes na branch

- `verifyPassword` reconhece apenas hashes Worker-compativeis de 100.000 iteracoes, sem tentar derivar hashes legados de 310.000.
- Novos hashes gerados pelo Worker e pelo script de provisionamento utilizam 100.000.
- Mantido o requisito de senha com no minimo 14 caracteres no hash de aplicacao.
- Criado script local para atualizar **apenas password_hash** no D1 de testes. Nao recria a conta nem altera segredo TOTP, codigos MFA, mesas ou tags.
- Hashes antigos de 310k passam a falhar **fechado** ate a rotacao explicita.

## ATENCAO SOBRE SEGURANCA

100k e o limite **da implementacao PBKDF2 do Cloudflare Workers**, nao uma
recomendacao moderna geral de senha. O custo de adivinhacao e menor que a
referencia OWASP de 600k PBKDF2-HMAC-SHA256 e nao deve ser tratado
como solucao de autenticacao de producao. Antes do primeiro cliente, decidir
e implementar KDF apropriado (p.ex. Argon2id em servico de autenticacao
com controle separado) ou provedor de identidade gerenciado, e testar limites
de CPU e resistencia a brute force.
Nao reduzir o numero de iteracoes abaixo de 100k para tentar corrigir o CPU
free; avaliar plataforma/plano/arquitetura.

## Procedimento para o operador — Windows PowerShell

Conferir que esta na pasta do repositorio e usar exatamente a branch de homologacao.

```powershell
cd "$HOME\Projetos\Orquestra"
git branch --show-current
git pull --ff-only origin chore/homolog-cloudflare
npm.cmd run typecheck
npm.cmd test
npm.cmd run build -w apps/web
```

1. Para gerar a substituicao do hash **sem exibir a senha**, configure o e-mail e senha
   do **mesmo** administrador ja existente. Pode usar uma nova senha forte
   (recomendado); guardar apenas no gerenciador de senhas.

```powershell
$env:TOORU_ADMIN_EMAIL = Read-Host "E-mail do administrador cadastrado"
$senha = Read-Host "Nova senha forte do administrador (min. 14 caracteres)" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($senha)
try { $env:TOORU_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
node scripts/rotate-admin-password-homolog.mjs
Remove-Item Env:TOORU_ADMIN_PASSWORD
```

2. Antes da importacao, confirmar explicitamente o D1 de homologacao e nao compartilhar arquivos de credenciais.

```powershell
npx.cmd wrangler d1 execute orquestra-homolog-db --remote --config services/api/wrangler.homolog.toml --file rotate-admin-password.homolog.local.sql
```

3. Verificar **apenas o algoritmo/numero de iteracoes**, nao exibir o hash:

```powershell
npx.cmd wrangler d1 execute orquestra-homolog-db --remote --config services/api/wrangler.homolog.toml --command "SELECT COUNT(*) AS total FROM admin_accounts WHERE status='ACTIVE' AND password_hash LIKE 'pbkdf2-sha256:100000:%';"
```

Esperado: `total = 1`. Se `0`, interrompa e diagnostique (e-mail incorreto
ou condicao do script nao satisfeita), sem criar um segundo administrador.

4. Remover o arquivo local confidencial:

```powershell
Remove-Item .\rotate-admin-password.homolog.local.sql
```

5. **Somente apos o hash ser confirmado** e a seguranca Access permanecer
ativa no hostname, publicar novamente o Worker completo:

```powershell
npx.cmd wrangler deploy --config services/api/wrangler.homolog.toml
```

O segredo `ADMIN_ENCRYPTION_KEY` ja cadastrado nao deve ser substituido.
A senha nova nao muda o segredo TOTP nem os codigos de recuperacao.
Nao fazer merge no `main` nem tocar `TOORU_LP`.

6. Testar login por senha, depois TOTP; validar em `wrangler tail` que
`NotSupportedError` desapareceu, e verificar ausencia de erros de CPU.
Se aparecer novo erro, nao tentar baixar iteracoes ainda mais.
