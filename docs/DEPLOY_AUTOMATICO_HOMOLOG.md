# Orquestra — integração GitHub → Cloudflare (somente homologação)

## Situação da automação

Workflow: `.github/workflows/deploy-homolog.yml`.
Destino fixo: `orquestra-homolog` (`kauenegeko.workers.dev`).
Banco D1 fixo: `orquestra-homolog-db`.
Gatilho: **push na branch `chore/homolog-cloudflare`**, nunca na `main`.
A publicação está **DESABILITADA por padrão** e só roda se a variável do repositório
`ORQUESTRA_HOMOLOG_DEPLOY_ENABLED` for exatamente `true`.

A automação valida TypeScript, testes da API, migrações no SQLite de teste e build Vite
antes de publicar. Verifica também a identidade do Worker, banco D1, ambiente e origem.
Não executa migrações remotas nem altera segredos existentes do Worker.

## Configuração única (proprietário da conta)

1. Em Cloudflare, acesse **API Tokens > Create Token**. Use o perfil
   **Edit Cloudflare Workers** ou um token customizado **Workers Editor**,
   restringindo ao **Worker existente `orquestra-homolog`** quando disponível.
   Se a interface não permitir esse escopo, restrinja ao máximo a conta e não dê
   permissões de edição de DNS, outros Workers ou de bancos de produção.
   Guarde o token em lugar seguro; nunca no Git/chat ou em arquivos do repositório.
2. Copie o **Account ID** da conta Cloudflare que possui o Worker de homologação.
3. No repositório GitHub `KaueBrunoLopes/Orquestra`, entre em
   **Settings > Secrets and variables > Actions > Secrets > New repository secret**.
   Crie `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID`.
4. Ainda em **Settings > Secrets and variables > Actions > Variables**, crie
   `ORQUESTRA_HOMOLOG_DEPLOY_ENABLED` com valor inicial `false`.
5. Verifique na Cloudflare que a aplicação **Access** continua protegendo
   `orquestra-homolog.kauenegeko.workers.dev` em todas as rotas.
6. Faça revisão e merge das correções do PR em `chore/homolog-cloudflare`.
   Essa operação, com variável `false`, executa o gatilho mas **não publica**.
7. Somente após verificar os segredos, as permissões, a configuração de Access
   e a revisão do PR, mude a variável para `true`. O **próximo push**
   na branch de homologação executará validação e deploy automaticamente.

> A mudança da variável de `false` para `true` **não executa deploy retroativo**.
> É necessário um novo push na branch `chore/homolog-cloudflare`. Não use a main.
> A opção nativa "Run workflow" para `workflow_dispatch` normalmente exige
> que o arquivo exista na branch padrão, portanto a automação foi configurada
> como `push` restrito à branch de homologação.

## Reversão e segurança

- Para **suspender novas implantações**, altere
  `ORQUESTRA_HOMOLOG_DEPLOY_ENABLED=false`.
- Um deploy pode alterar o código do Worker **existente**; os dados do D1 não
  são apagados e a automação não executa comandos de migração.
- Evite renomear Worker/banco ou mudar `APP_ORIGIN` sem revisão.
- Para reverter código, publique um commit revertido em `chore/homolog-cloudflare`.
- Nunca armazene chaves TOTP, senha de administrador ou `ADMIN_ENCRYPTION_KEY`
  como parte deste workflow. Esse segredo já deve permanecer na Cloudflare.
- O site institucional `toorusolucoes.com.br`, o projeto `TOORU_LP`, DNS e
  Worker de produção não são alvos desse fluxo.

## Testes de homologação após publicar

- Teste 32: desconectar o computador → painel informa que pode não receber chamados,
  mesmo sem atualizar.
- Teste 65: reconectar → recuperar chamados e status automaticamente.
- Teste 46: bloquear e reativar tag NFC aberta → recuperar página sem reescaneamento.
- Teste 53: alterar cardápio → página NFC visível recebe novo link sem F5.
- Teste 67 (regressão): liberar mesa → sessão antiga continua exigindo novo escaneamento.

Documentação oficial:
- https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/
- https://developers.cloudflare.com/workers/authorization/
- https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows
