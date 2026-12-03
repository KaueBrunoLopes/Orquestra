# Vértice (TOORU) — atendimento NFC e operação integrada para restaurantes

Plataforma SaaS modular da TOORU: cliente pela placa NFC da mesa, painel do restaurante, equipe individual
(pedidos, cozinha digital, caixa, impressão) e administração TOORU. Antigo nome: Orquestra.

**Comece por [docs/CONTEXTO_ATUAL_VERTICE.md](docs/CONTEXTO_ATUAL_VERTICE.md)**: estado atual, arquitetura,
módulos, segurança, publicação, backup, rollback, pendências e próximos passos, num documento só.

## Estado em uma linha

Desenvolvimento P0–P7 publicado **só em homologação** (`chore/homolog-cloudflare`). Produção (`main`) preservada.
Liberação comercial não autorizada.

## Estrutura

```text
apps/web/src/{cliente,restaurante,admin,shared}   Interfaces React + Vite
services/api/src                                    Worker Cloudflare (rotas, domínio, auth, hub WebSocket)
services/api/test                                   Testes TypeScript e SQLite
database/migrations                                 Migrações D1 (aditivas, 0001–0030)
scripts                                             Gates de CI, backup TOORUBK1, simulações e sondas somente leitura
ops                                                 Política Free-first e evidências de lançamento
.github/workflows                                   CI, navegador, backup e deploy da homologação
docs                                                Documentação (histórico em docs/historico)
```

## Rodar localmente

Requisitos: Node.js 22+ e npm. Não precisa de conta Cloudflare.

```bash
npm ci
npm run build -w apps/web
npm run db:migrate:local
npm run dev                 # http://localhost:8787  (/restaurante, /admin, /equipe)
```

Validação rápida: `npm run typecheck && npm test`. A bateria completa está em `.github/workflows/ci.yml`.

Os IDs de `services/api/wrangler.toml` são de exemplo. Nunca grave URLs locais ou provisórias em placas NFC reais.

## Primeiro administrador (ambiente novo)

`scripts/provision-admin.mjs` gera o SQL de bootstrap e o segredo TOTP a partir de `TOORU_ADMIN_EMAIL`,
`TOORU_ADMIN_PASSWORD` (14+ caracteres) e `TOORU_ADMIN_ENCRYPTION_KEY` (32 bytes base64url) definidos só no
ambiente local. Importe o SQL, configure `ADMIN_ENCRYPTION_KEY` no Worker com o mesmo valor e apague o arquivo.
