# Homologacao Cloudflare — Orquestra

**Status:** ambiente de homologação já utilizado em testes funcionais. A automação GitHub → Cloudflare foi preparada separadamente e permanece **desabilitada até a configuração das credenciais e da variável de autorização**. Consulte [DEPLOY_AUTOMATICO_HOMOLOG.md](DEPLOY_AUTOMATICO_HOMOLOG.md).

## Isolamento comprovavel

| Recurso | Homologacao | Desenvolvimento/local |
|---|---|---|
| Worker | `orquestra-homolog` | `tooru-restaurantes-api` |
| Arquivo Wrangler | `services/api/wrangler.homolog.toml` | `services/api/wrangler.toml` |
| D1 | `orquestra-homolog-db` | `tooru-restaurantes-local` |
| D1 UUID | `eb3fafcf-c853-40a1-8acb-38b5e9210284` | identificador ficticio |
| Durable Objects | namespace vinculado ao Worker de homologacao | namespace do Worker local |
| Rate limits | `26111803` e `26111804` | `26111801` e `26111802` |

O site institucional `tooru`, seu repositório `TOORU_LP`, suas rotas e o DNS do dominio `toorusolucoes.com.br` nao fazem parte desta configuração.

A URL de teste prevista e **https://orquestra-homolog.kauenegeko.workers.dev** (derivada do subdominio workers.dev exibido na conta, confirmar antes de implantar).

## Bloqueio indispensavel antes de publicar

**NUNCA fazer deploy publicamente sem Cloudflare Access ativo.** Em
Cloudflare Zero Trust, criar uma aplicacao **Self-hosted** exclusiva para
`orquestra-homolog.kauenegeko.workers.dev`, com politica **Allow** apenas para
os e-mails de teste autorizados. Nao habilitar **Protect all Workers**
na conta: o Worker `tooru` do site institucional deve continuar intacto.

Testar que o hostname exige autenticação, incluindo caminhos
`/admin`, `/restaurante` e `/t/qualquer-tag`.
Nao criar politicas Bypass no aplicativo de homologacao.
Se o Workers Access nao estiver disponivel no plano, interromper o deploy e rever a protecao antes de prosseguir.

## Preparacao local — apenas apos Access configurado

Requisitos: Node.js 22+, npm e permissao na conta Cloudflare.

```bash
git checkout chore/homolog-cloudflare
npm install
npm run typecheck
npm test
npm run build -w apps/web
npx wrangler login
```

O projeto do Worker usa o mesmo dominio para frontend e API, com cookies `Secure`
em homologacao por `ENVIRONMENT = "homologation"`.

## Banco exclusivo de homologacao

**Verificar o nome e o UUID antes de rodar qualquer comando remoto.**
Aplicar as migrações numeradas `0001` a `0004` apenas no D1 de teste:

```bash
npx wrangler d1 migrations list DB --remote --config services/api/wrangler.homolog.toml
npm run db:migrate:homolog
```

`--remote` altera **somente** o banco associado a `DB` no arquivo passado por `--config`. Nao rodar o comando antigo `db:migrate:remote` que usa o arquivo local com ID de exemplo; nao usar o D1 de producao.

## Primeiro acesso administrativo

O repositório possui `scripts/provision-admin.mjs`, que gera
`bootstrap-admin.local.sql` com dados privados. Gerar fora do GitHub,
usando `TOORU_ADMIN_EMAIL`, `TOORU_ADMIN_PASSWORD` e uma chave aleatoria
`TOORU_ADMIN_ENCRYPTION_KEY` (32 bytes em base64url); nao colocar
esses valores em codigo, commits, screenshots ou no chat.

Depois de migrar o D1, importar o arquivo SQL somente no banco de homologacao:

```bash
npx wrangler d1 execute DB --remote --config services/api/wrangler.homolog.toml --file bootstrap-admin.local.sql
```

Configurar o segredo do Worker com **a mesma chave**:

```bash
npx wrangler secret put ADMIN_ENCRYPTION_KEY --config services/api/wrangler.homolog.toml
```

Apagar `bootstrap-admin.local.sql` apos importacao bem-sucedida.
Guardar segredo TOTP e codigos MFA de recuperacao em local seguro.

## Deploy manual de homologacao (NAO autorizado/executado nesta etapa)

Somente apos o Access estar confirmado e o banco migrado:

```bash
npm run deploy:homolog
```

O deploy automatizado é restrito a `chore/homolog-cloudflare`, com validação e trava `ORQUESTRA_HOMOLOG_DEPLOY_ENABLED=true`; não há deploy automático da `main`. O comando publica o Worker exclusivo `orquestra-homolog`, sem alterar o Worker institucional `tooru` ou o repositório `TOORU_LP`. Consulte [DEPLOY_AUTOMATICO_HOMOLOG.md](DEPLOY_AUTOMATICO_HOMOLOG.md).

## URLs temporarias e teste NFC

`PUBLIC_TAG_ORIGIN` aponta para o hostname de testes para permitir
criar **tags ficticias** e verificar o fluxo da mesa no navegador.
**Nunca programar tags NFC fisicas ou imprimir materiais definitivos com
URLs `workers.dev`**: as tags comerciais precisam da URL canônica permanente,
a ser aprovada antes do piloto.

Depois da publicacao, testar `/api/v1/health`, login `/admin`,
cadastro ficticio, tag, `/t/{id}`, painel `/restaurante`, pedido de garcom
e de conta, reconexao, revogacao de sessao, notificacoes e simultaneidade.

## Pendencias

- Instalar/configurar Cloudflare Zero Trust + Access para **este hostname somente**.
- Confirmar o subdominio `kauenegeko.workers.dev` apresentado na conta.
- Rodar migracoes e importar admin em homologacao sob controle do proprietario.
- Executar testes reais Worker + D1 + Durable Objects + WebSocket.
- Medir consumo de D1, latencia p95 e custo antes de liberar restaurantes reais.
- Configurar backup/restore e monitoramento antes do piloto.
