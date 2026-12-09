# Orquestra Restaurante — TOORU

SaaS modular de atendimento NFC/QR e operação de restaurantes. Vértice é o nome interno; nomes técnicos e domínio das placas permanecem estáveis.

**Comece por [contexto vigente](docs/CONTEXTO_ATUAL_VERTICE.md).** Checkpoint 09/12/2026: MENU-P7 em produção ([deploy](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/48331032894)), PDV + liberação gerencial em homolog ([deploy](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/48396344510)), [PR #202](https://github.com/KaueBrunoLopes/Orquestra/pull/202) em validação. Revalidar refs, CI e backup do HEAD exato; estado de cada restaurante não é inferido do deploy.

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
database/migrations                 0001–0047; histórico imutável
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

**Refinamento:** prioridade atual #202 e liberação consolidada do PDV; REF-05–11 pausadas. Ver contexto vigente para pendências e riscos.


### Cardápio digital — MENU-P7 publicado em produção
[Auditoria MENU-P0 e planejamento](docs/MENU_P0_AUDITORIA_E_PLANO.md) · [benchmark MenuDino](docs/benchmark-cardapio-menudino/README.md) · [pedidos diretos](docs/benchmark-cardapio-menudino/DECISAO-PEDIDOS-DIRETOS.md).

### PDV operacional e garçom mobile
[Plano e decisões PDV](docs/PDV_OPERACIONAL_PLANO.md) · [PR #202](https://github.com/KaueBrunoLopes/Orquestra/pull/202). Produção exige gate específico 0041–0047; não repetir MENU-P7.
