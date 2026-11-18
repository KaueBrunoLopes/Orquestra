# Sprint 01 — Registro de implementação e evidências

Data inicial: 2026-11-17.

## Implementado em código

- Estrutura de monorepo npm e três interfaces React em rotas próprias.
- Worker com roteamento da API, validação de entrada, CSRF por Origin em métodos de escrita e cookies HttpOnly.
- D1 com migrações, FKs de tenant, índices únicos parciais, tags NFC permanentes e proteção SQL contra alteração do identificador público.
- Abertura por tag após inicialização visível, sessões anônimas, solicitações compartilhadas por ocupação com participação individual.
- Operações do restaurante: login limitado a 3, expiração de 24 h, dashboard, conclusão, liberação com motivo, histórico mensal e CSV, preferências de som, revogação de sessões.
- Admin: login individual TOTP, cadastro de restaurantes, edição de marca/menu, mesas, tags, redefinição/bloqueio sem mudar URL, reset de credenciais, logs.
- Durable Object hibernável, outbox D1 e sincronização por snapshot/polling em caso de lacunas.
- Limpeza horária que verifica o calendário LOCAL do restaurante, elegibilidade após dia 5 às 03 h e retenção separada de auditoria 30 dias.
- Marca TOORU aplicada ao frontend.

## Testes efetivamente executados neste ambiente

- `tsc -p services/api/tsconfig.json --noEmit` — passou.
- `node --experimental-strip-types --test services/api/test/*.test.ts` — 10 testes passaram.
- `python services/api/test/schema_test.py` — passou (NFC imutável, um único PENDING, tenant e cascata).
- Parser TypeScript para todos os arquivos TSX — passou (verificação sintática, **não build nem typecheck do frontend**).

## Não concluído / requer verificação antes do piloto

- Executar `npm install` (a rede do container não resolve registry.npmjs.org), build Vite e testes reais de Wrangler/D1/DO.
- Validar empiricamente a admissão concorrente de 3 sessões; transações e publicação de eventos sob corrida.
- Completar MFA de recuperação e ações operacionais pendentes, como manipulação de bloqueios por múltiplas tags e suporte a fluxos não usuais.
- Criar suíte Playwright, testar iOS/Android com tags, recuperar falhas reais de rede.
- Definir domínio canônico HTTPS permanente e configurar/validar CORS, CSRF, cookies e cabeçalhos em produção.
- Instalar agendamento, backups criptografados e testes de restauração; revisão jurídica de retenção.
- Conectar GitHub em um repositório privado separado e aprovar CI/publicação manual.

## Regras de mudança

- DEC-045: links por tag NFC não mudam por reset, bloqueio ou liberação.
- DEC-046: mês calendário local de criação, expurgo a partir do dia 5 do mês seguinte; não excluir PENDING; auditoria 30 dias.

## Sprint 02 — Orquestra Efficiency (em revisão)

- Painel: eventos incrementais de mesa/chamados, redução do polling de 15 segundos para 5 min conectado/60 s desconectado, com snapshots obrigatórios após lacunas e reconexões.
- Durable Object: autorização de todos os sockets por lote em uma consulta D1, sem cache de acesso.
- Limites nativos aproximados da Cloudflare nas rotas públicas, com fallback D1; login/MFA mantêm limite persistente.
- Integração MFA: rotas administrativas de recuperação adicionadas à API e alinhadas com interface e migrações.
- Evidências locais: testes unitários, de reducer em tempo real, WebSockets com mocks, transações SQLite e verificação TypeScript da API. Verificar CI após push.
- Sem deploy Cloudflare, sem merge; testes E2E reais e medições continuam pendentes.
