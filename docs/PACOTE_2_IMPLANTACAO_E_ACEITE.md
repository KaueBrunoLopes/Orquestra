# ORQUESTRA — Pacote 2 | Implantação, integridade e roteiro de aceite

**Escopo:** operação do restaurante e auditoria da TOORU. **Destinação:** somente `chore/homolog-cloudflare`; não alterar `main`, produção, domínio, NFC, CSS ou projetos externos.
**Banco:** sem novas migrações, sem `ALTER TABLE`, sem exclusão de histórico.

## Mudanças entregues
| ID | Implementação | Fonte de dados |
|---|---|---|
| 07 / #19 | Marcadores `Garçom` e `Conta` com tempo no card de cada mesa, independentes, iguais aos da fila | `dashboard.pendingRequests`, `waitTimeLabel`, `clockMs+serverOffsetMs` |
| 08 | Alterar senha no próprio portal do restaurante, senha atual obrigatória e nova com 14–128 caracteres, letra e número, confirmação, PBKDF2 já adotado | `POST /api/v1/restaurant/password`, `restaurant_accounts`, `auth_sessions` |
| 09 | Revogação individual auditada e proteção contra sessão expirada, opção de encerrar outras sessões preservando a atual; encerramento de todas ao mudar senha | `DELETE /api/v1/restaurant/sessions/:id`, `POST /api/v1/restaurant/sessions/revoke-others` |
| 10 | Consultar auditoria com MFA, filtro por restaurante, ação, tipo de responsável, data inicial/final UTC e paginação de 50 | `GET /api/v1/admin/audit-logs`, `audit_logs` |

## Invariantes e decisões de segurança
1. A troca de senha autentica o operador, verifica a senha atual e limita tentativas. Hash novo: PBKDF2 SHA-256, 100 mil iterações, como no projeto.
2. A troca é condicional ao hash anterior e `credentials_version`. Apenas a troca vencedora provoca revogação de sessões, auditoria e sincronização WebSocket. O novo login requer a nova senha; a sessão que iniciou a troca também é encerrada.
3. Senhas nunca entram em logs, auditorias ou URLs. Dados de contas administrativas TOORU/MFA não são modificados.
4. Revogações individuais limitadas pelo `restaurant_id` autenticado e somente para sessão ativa. O logout da sessão atual limpa o cookie.
5. Revogar outros dispositivos preserva a sessão atual; o Durable Object revalida as sessões durante broadcasts e fecha sockets revogados. Abas do mesmo navegador podem compartilhar um único cookie, não representando dispositivos independentes.
6. A auditoria é acessível exclusivamente após `adminAuth` com MFA; campos `metadata`, segredos e tokens não são retornados. Filtros parametrizados e limitados a 101 páginas.
7. Marcadores nos cards são calculados no navegador usando a fila carregada; nenhum polling D1 adicional. Contagem/ordenação da fila e prioridade `BILL` continuam idênticas.
8. Não alterar histórico CSV, retenção, deduplicação, sessão NFC, URLs permanentes, fechamento por conta, bloqueio por tag ou suspensão de restaurante.
9. A tabela `audit_logs` utiliza o mecanismo de retenção do projeto; não criar retenção ilimitada neste pacote.
10. Nenhuma alteração de CSS, layout global, marca ou Worker institucional TOORU.

## Verificação automatizada
Executar no último SHA:
```sh
npm install --no-audit
npm run typecheck
npm test
python services/api/test/schema_test.py
python services/api/test/queries_test.py
python services/api/test/sprint02_integration_test.py
python services/api/test/tenant_isolation_test.py
python services/api/test/concurrency_critical_test.py
python services/api/test/mesa_nfc_pacote1_test.py
python services/api/test/mesa_pending_shared_test.py
python services/api/test/pacote2_seguranca_test.py
python services/api/test/branding_schema_test.py
npm run build -w apps/web
```
O CI e o workflow pré-deploy exigem os testes atuais. Não aceitar qualquer regressão.

## Roteiro manual focalizado (4 jornadas)
**J2-07 — Tempo no card:** ativar uma mesa e gerar WAITER e BILL em duas tags. Os tempos de cada tipo aparecem no mesmo card e na fila, crescem sem F5 e somem após atendimento/encerramento. Conferir outra mesa sem marcador, fila BILL prioritária e operação sem novos requests D1 por cronômetro.

**J2-08 — Senha do restaurante:** com duas sessões em navegadores separados, tentar senha atual errada, confirmação divergente, senha fraca e senha idêntica; todas devem falhar sem troca. Alterar para senha válida: sessão atual e outro navegador perdem acesso; login antigo falha e novo funciona. Tentar duas alterações concorrentes: apenas uma deve vencer; auditoria por operação vencedora. Não divulgar valores reais.

**J2-09 — Dispositivos:** com três sessões, quarto login bloqueado. Encerrar outra sessão: só ela perde acesso; atual permanece; outro restaurante não é afetado. Encerrar todas as outras: a atual funciona, as demais são revogadas. Encerrar a própria: cookie removido e login exigido. Conferir a resposta de WebSocket/reconexão e limite de 24 horas.

**J2-10 — Auditoria:** entrar como TOORU com MFA. Buscar por restaurante, tipo de responsável, ação e datas; conferir 50 itens/página e paginação. Sem MFA e sem autenticação, acesso negado. Metadados não retornam pela API. Alterações de senha e revogações aparecem no restaurante correto; não há vazamento em ações globais.

## Critério de entrega e rollback
- Branch isolada → PR revisão de diff → CI verde → merge somente em `chore/homolog-cloudflare` → deploy automático → conferir versão Worker → jornadas manuais autenticadas.
- Marcar `PASSOU/FALHOU/BLOQUEADO/NÃO EXECUTADO` por jornada e registrar evidências sem segredos.
- Se regressão, reverter o código do Worker na homologação. Sem migração D1 neste pacote.
- CI verde e Wrangler publicado **não** provam as jornadas manuais; não promover para `main` ou produção sem autorização separada.
