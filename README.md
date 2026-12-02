# TOORU — Atendimento NFC para Restaurantes

> **Continuidade do Vértice (02/12/2026):** leia o [contexto operacional atualizado](docs/CONTEXTO_ATUAL_VERTICE.md). Para começar um chat novo, copie o [prompt de retomada](docs/PROMPT_NOVA_CONVERSA_VERTICE.md). O roadmap inclui P2-UX: redesign somente visual do painel do restaurante inspirado no Figma do Revendas. Backup D1 via GitHub Actions planejado; BitLocker não é condição obrigatória. Este README contém histórico; não autoriza deploy.


**Estado atual:** projeto ORQUESTRA em desenvolvimento, com Worker de **homologação Cloudflare** publicado e CI em GitHub. Não é uma implantação aprovada para clientes reais. Base histórica: especificações TOORU v1.2, DEC-001–DEC-046.

## Arquitetura

- **Interface cliente**: `/t/{publicTagId}` — NFC com URL física PERMANENTE por tag; GET de pré-visualização não abre ocupação. Após renderização visível, o aplicativo executa POST de abertura, sem confirmação extra.
- **Painel restaurante**: `/restaurante` — login compartilhado, máximo 3 sessões, 24 h; grade de mesas, pedidos de conta primeiro, som configurável, liberação manual, histórico/CSV.
- **Administração TOORU**: `/admin` — senha individual seguida de TOTP; restaurantes, mesas, tags, bloqueio e redefinição de sessões sem mudar URLs.
- **Serviços**: Worker TypeScript, Cloudflare D1 (migrações SQLite), Durable Objects com WebSocket Hibernation, outbox, expurgo por Cron.
- **Frontend**: React + TypeScript + Vite, três interfaces independentes sob o mesmo domínio para evitar problemas de cookies entre origens. Identity: bordô `#8B0F14` e creme `#F4EDE4`, com símbolo TOORU fornecido.

## Estrutura

```text
apps/web/src/{cliente,restaurante,admin}  Interfaces
services/api/src                       Worker, hub, regras, criptografia
services/api/test                      Testes TypeScript + SQLite
services/api/wrangler.toml             Configuração de desenvolvimento (IDs de exemplo)
database/migrations                    Schema D1
scripts/provision-admin.mjs            Bootstrap seguro de administrador
.github/workflows/ci.yml              Pipeline ativo: testes TypeScript, Node, SQLite e build
docs                                   Registro técnico e verificações
```

## Como iniciar localmente (após instalar as dependências)

Requisitos: Node.js 22+, npm, conta Cloudflare apenas para futura implantação. Não é necessário conectar uma conta para rodar em modo local.

```bash
npm ci
npm run build -w apps/web
npm run db:migrate:local
npm run dev
```

A aplicação deverá abrir na URL local exposta por Wrangler (padrão `http://localhost:8787`). Para editar o frontend com hot reload, em outro terminal rode `npm run dev:web` e acesse `http://localhost:5173`.

Os valores `database_id` e `PUBLIC_TAG_ORIGIN` no `wrangler.toml` **não são valores de produção**. A criação de tags físicas é bloqueada enquanto não existir um domínio canônico HTTPS real configurado. **Não escreva URLs localhost ou domínios provisórios em tags NFC reais.**

## Provisionar o primeiro administrador

1. Crie uma chave aleatória de 32 bytes e armazene o valor em base64url como `TOORU_ADMIN_ENCRYPTION_KEY` apenas no ambiente seguro.
2. Defina `TOORU_ADMIN_EMAIL` e `TOORU_ADMIN_PASSWORD` (mínimo 14 caracteres) em variáveis de ambiente locais, sem gravá-las no código.
3. Execute `node scripts/provision-admin.mjs`; o script gera `bootstrap-admin.local.sql` e mostra o segredo TOTP para configurar um aplicativo autenticador.
4. Importe o arquivo SQL no D1 **local** com Wrangler; na produção, utilize procedimento administrativo revisado, sem expor o SQL ou a senha no histórico de comandos.
5. Configure `ADMIN_ENCRYPTION_KEY` no segredo do Worker com o mesmo valor da variável do provisionamento.
6. Elimine o arquivo confidencial após importar e guarde os códigos/segredo de recuperação fora do repositório.

**Recuperação MFA:** fluxo de códigos de uso único e rotação com TOTP implementado em código; ainda deve ser homologado em ambiente real antes de produção.

## Comandos de validação

```bash
npm run typecheck
npm test
python services/api/test/schema_test.py
npm run build -w apps/web
```

## Eficiência e custos

- Painel baseado em eventos WebSocket incrementais para ocupação e chamados; outras alterações e lacunas de versão acionam snapshot D1.
- Atualização de segurança: a cada 5 minutos com conexão saudável; a cada 60 segundos se desconectado e aba visível, com sincronização imediata ao reconectar.
- Um único SELECT de autorização D1 por lote de transmissão WebSocket, sem cache de permissões revogadas.
- Bindings nativos aproximados de rate limit para chamadas públicas, com fallback persistente no D1.
- Consulte `docs/EFICIENCIA.md` para estimativas e pontos ainda pendentes de homologação.

## Política de retenção

- Histórico de chamados por **mês da criação no fuso IANA do restaurante**.
- Disponível até o dia **4 do mês seguinte**. A partir do **dia 5, às 03h locais**, as requisições FINALIZADAS do mês anterior são elegíveis a exclusão. Chamados PENDING são preservados.
- Expurgo é executado em lotes pequenos por Cron (a cada hora, via agendamento UTC); execução idempotente. Logs de auditoria têm retenção de 30 dias corridos separadamente.
- Backup diário e ensaio de recuperação mensal serão implantados na etapa de operação, não neste sprint.

## Limitações e bloqueios antes do piloto real

- `npm ci`, `npm run typecheck`, `npm test`, testes SQLite e `npm run build -w apps/web` são executados pelo GitHub Actions antes do deploy de homologação. Esses testes **não substituem** a validação autenticada em navegadores reais ou testes de carga.
- Testes de concorrência e ponta a ponta (Worker + D1 + WebSocket) ainda pendentes.
- Precisamos de domínio NFC definitivo e ensaio de tags reais com iOS/Android.
- Validar proteção adicional antiabuso distribuída, recuperação MFA em runtime real, política de backups, operações agendadas e restauração.
- Validar modelos de autorização e consistência com revisão de segurança; não há garantias de produção ainda.
- Homologação Cloudflare + GitHub CI/CD estão configurados. A implantação de produção requer validação separada de domínios, permissões, segredos, backups/restauração, monitoramento e controles de borda.
- Não confundir reconfiguração lógica do acesso com proteção contra clonagem da URL permanente.

## GitHub

Repositório privado: [KaueBrunoLopes/Orquestra](https://github.com/KaueBrunoLopes/Orquestra), separado do site institucional TOORU. **`main` permanece em produção não alterada por entregas de homologação.** Branch de homologação: `chore/homolog-cloudflare`. Cada mudança deve passar por PR, validações e publicação **somente de homologação**.

## Identidade por restaurante (branch feature/personalizacao-essencial-capa)

O cadastro de restaurantes passa a criar o estabelecimento **SUSPENDED** (em preparação). O admin TOORU define nome, fuso horário, logotipo HTTPS, capa HTTPS, link do cardápio, duas cores HEX acessíveis e mensagem de boas-vindas. Depois configura acesso operacional, mesa e ao menos uma tag NFC ativa antes de ativar o restaurante. Existe pré-visualização não interativa com as cores e textos ainda não salvos.

Os campos de logo e capa são **URLs HTTPS externas**, não upload de arquivos. Para produção, hospedar imagens em CDN controlada com autorização do estabelecimento. Recomenda-se WebP para reduzir custo de tráfego e carregamento. Nenhum componente adicional de armazenamento é exigido nesta versão.

**Migração**: `0004_branding.sql` deve ser aplicada em D1 depois das migrations anteriores. Preserva restaurantes existentes, cores padrão e endereços de tags NFC imutáveis.

**Notas de segurança**: URLs devem ser HTTPS e sem credenciais; cores devem atingir contraste mínimo de 4,5:1. O fuso não pode ser alterado após haver chamados, para preservar o histórico mensal. Ativação exige credencial operacional, mesa ativa e tag ativa. A prévia não chama a API de atendimento.


## Homologacao isolada na Cloudflare

Para usar o D1 isolado `orquestra-homolog-db`, sem publicar nem alterar a TOORU institucional, utilizar exclusivamente `services/api/wrangler.homolog.toml`. **Confirmar separadamente, na conta Cloudflare, as políticas de Access/WAF e os recursos de backup; a presença dessas proteções não é comprovada pelo código.** Roteiro completo: [docs/HOMOLOGACAO_CLOUDFLARE.md](docs/HOMOLOGACAO_CLOUDFLARE.md).


## Pacote 2.5 — Robustez pré-Pacote 3

- **API:** JSON de escrita é limitado a **8 KiB reais**, inclusive com `Content-Length` ausente ou incorreto. Acima do limite: `413 PAYLOAD_TOO_LARGE`; JSON malformado ou não objeto: `400 INVALID_JSON`.
- **Dependências:** `package-lock.json` (npm workspaces) é versionado e os workflows usam `npm ci`. Auditoria das dependências **de produção** (`npm audit --omit=dev --audit-level=high`) bloqueia CI/deploy se detectar vulnerabilidades altas ou críticas. Dependências de desenvolvimento exigem revisão adicional antes de produção.
- **Integridade:** não altera NFC, login/MFA, sessões, D1, migrations, horários, visual ou Cloudflare produção.
- **Pendente de validação externa:** confirmar backup/restauração em banco separado, regras Cloudflare Access/WAF e medições reais (p95, linhas D1, DO/WebSocket) antes de piloto comercial.
- **Rastreamento:** [Issue #27](https://github.com/KaueBrunoLopes/Orquestra/issues/27); avaliações históricas em `docs/AUDITORIA_PRE_P3_SEGURANCA_OTIMIZACAO_ORGANIZACAO.md` (branch de auditoria).
