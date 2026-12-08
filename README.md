# Orquestra Restaurante — TOORU

SaaS modular de atendimento NFC/QR e operação de restaurantes. Vértice é o nome interno; nomes técnicos e domínio das placas permanecem estáveis.

**Comece por [contexto vigente](docs/CONTEXTO_ATUAL_VERTICE.md).** Checkpoint 08/12/2026: REF-02 + SEC01 + UX21 + REF-00 publicadas em homologação e produção no SHA `1d9333bdf61e42fd17bb80a8b7c1b14893b62e85` ([deploy produção](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/48085300569)). Revalidar refs e runs; estado de cada restaurante não é inferido do deploy.

## Documentação

- [REF-04 — baseline e protocolo de desempenho](docs/REF04_DESEMPENHO.md)
- [REF-03 — inventário de arquitetura](docs/REF03_INVENTARIO_ARQUITETURA.md)
- [REF-02 — segurança operacional](docs/REF02_SEGURANCA_OPERACIONAL.md)
- [Auditoria de arquitetura e plano de refinamento](docs/ARQUITETURA_E_REFINAMENTO.md)
- [Prompt mestre de refinamento](docs/PROMPT_MESTRE_REFINAMENTO.md) e [retomada](docs/PROMPT_RETOMADA_VERTICE.md)
- [Runbook de operação e recuperação](docs/RUNBOOK_OPERACAO_RECUPERACAO_VERTICE.md)
- [Decisões de produto aprovadas](docs/VERTICE_DOCUMENTO_MESTRE_APROVADO_2026-11-24.md)
- [Histórico](docs/historico/) e [especificação original](docs/spec_v1_2/)

## Estrutura

```text
apps/web/src/{cliente,restaurante,admin,club,fila,shared} React + Vite
services/api/src/{auth,domain,routes}  Worker TypeScript, D1, DO/WebSocket
services/api/test                    testes TS e SQLite
database/migrations                 0001–0037; histórico imutável
scripts                             testes, backup, gates e operação
ops                                 política Free-first e evidências
.github/workflows                   CI, navegador, backup e deploy
docs                                contexto, regras, arquitetura e histórico
```

## Rodar localmente

Node.js 22+ e npm; apenas dados fictícios, sem conta Cloudflare.

```bash
npm ci
npm run build -w apps/web
npm run db:migrate:local
npm run dev
npm run typecheck
npm test
```

Local: http://localhost:8787 (/restaurante, /admin, /equipe). Os IDs do wrangler.toml são de exemplo. Nunca gravar URLs locais/homolog em placas comerciais. Domínio público definitivo: https://restaurante.toorusolucoes.com.br.

## Mudanças e publicação

Criar PR de trabalho para homolog, preservar contratos/segurança e atualizar docs; aprovação CI/browser no SHA exato, backup real autorizado via etiqueta do proprietário, fast-forward homolog, smoke e autorização separada de produção. Até PRs documentais seguem o fluxo; push em main/homolog dispara deploy. Não executar provisionamento, importação, reset, rollback, migração remota ou exclusão por rotina. Ver seção 7 do contexto. Primeira criação de admin em ambiente novo: procedimento controlado `scripts/provision-admin.mjs` e runbook, nunca repetir em produção.

**Refinamento:** SEC01 publicada, REF-02 publicada com pendências remotas, REF-03 documental sem mudanças operacionais, UX19 superada, validação física e métricas de UX21 pendentes. Não iniciar reescrita ou novos módulos durante estabilização.


### Cardápio digital — missão 08/12/2026
[Auditoria MENU-P0 e planejamento](docs/MENU_P0_AUDITORIA_E_PLANO.md) · [benchmark MenuDino](docs/benchmark-cardapio-menudino/README.md) · [pedidos diretos](docs/benchmark-cardapio-menudino/DECISAO-PEDIDOS-DIRETOS.md).
