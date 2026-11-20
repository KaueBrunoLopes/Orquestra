# ORQUESTRA — Pendências por funcionalidade em todas as tags NFC

**Escopo:** correção operacional de `Chamar garçom` e `Pedir a conta` em múltiplas tags da mesma mesa/ocupação. Sem redesign, sem migrações e sem alteração de recursos de produção.

## Comportamento previsto

- Uma mesa pode ter, simultaneamente, **no máximo um chamado pendente de cada tipo**: `WAITER` e `BILL`.
- Quando uma tag cria `WAITER`, **todas as tags da mesma ocupação** desabilitam o botão `Chamar garçom` assim que sincronizam o estado.
- Quando uma tag cria `BILL`, **todas as tags da mesma ocupação** desabilitam o botão `Pedir a conta`.
- Bloquear `WAITER` **não bloqueia** `BILL`, nem vice-versa. A prioridade da conta sobre o garçom permanece no portal operacional.
- Mensagem compartilhada para garçom: **“Esta mesa já chamou o garçom. Nossa equipe foi avisada e logo irá até vocês.”**
- Mensagem compartilhada para conta: **“Esta mesa já pediu a conta. Nossa equipe foi avisada e logo a levará.”**
- Se foi o próprio aparelho que solicitou, a mensagem será de confirmação pessoal da solicitação.
- O botão só fica habilitado **após** confirmação de estado pelo servidor; não mostrar botão ativo quando o estado está desconhecido.
- Ao atender um chamado de garçom e permanecer aberta a ocupação, seu botão é liberado nas tags após sincronização. No caso de conta concluída, prevalece a regra de **encerramento da ocupação**: não reabilitar a conta em sessão encerrada.
- O sistema continua **deduplicando no servidor** até entre dois toques quase simultâneos, mesmo no intervalo de sincronização de até ~10 segundos.

## API e proteção de dados

O `GET /api/v1/public/tags/:publicTagId/requests`, já protegido por sessão NFC da própria tag e `clientAuth`, retorna:
`tablePending: {WAITER:boolean, BILL:boolean}`.

A consulta usa somente `restaurant_id` e `table_session_id` da ocupação autenticada, `status='PENDING'`, com retorno de **tipos**, não IDs ou dados dos outros clientes. Mantém `tableWaiterPending` por compatibilidade com páginas antigas. Não cria nova tabela, rota ou mecanismo de identificação dos participantes.

## Revisão e testes essenciais

1. **T1 — Garçom:** dois celulares/perfis separados na mesma mesa, duas tags. Tag A chama garçom; apenas **um WAITER** deve existir; botão WAITER desativado em ambas, mensagem apropriada; BILL ativo nas duas.
2. **T2 — Conta:** tag B pede a conta; apenas **um BILL**; BILL desativado em ambas com a mensagem; WAITER permanece desativado porque ainda pendente.
3. **T3 — Atendimento:** marcar WAITER atendido; WAITER volta a ficar disponível nas duas tags, enquanto BILL segue pendente. Concluir BILL e validar encerramento, sem ressuscitar acesso.
4. **T4 — Isolamento:** outras mesas, novas ocupações e outros restaurantes não herdam bloqueios ou avisos anteriores. Tag bloqueada/suspensa e aba offline não podem efetuar pedidos.
5. **T5 — Concorrência:** duas tags acionam o mesmo tipo quase simultaneamente, inclusive antes do próximo GET. O Worker mantém um chamado por tipo/ocupação; o front atualiza as duas tags até o próximo ciclo de até 10s, quando visíveis e online.
6. **T6 — Regressão:** rodar CI completo, testes de tenant/concurrency/NFC/branding e build; confirmar prioridade de `BILL`, histórico CSV, idempotência, acesso TOORU, NFC permanente, sessão após suspensão e contador de espera inalterados.

**Nota:** o teste SQLite verifica a consulta real e a regra de deduplicação, mas não substitui a prova em dois aparelhos reais. Não fechar a ocorrência sem a prova na homologação.

## Política de implantação

- Branch isolada `fix/nfc-disable-pending-by-type`; base `chore/homolog-cloudflare`.
- Arquivos alterados limitados à API de status, portal NFC, utilitário de mensagens e testes.
- **Proibido** alterar design, CSS, D1/migrations, credenciais, DNS, `main`, produção ou outros Workers.
- Integrar na homologação apenas após CI verde e revisar o diff antes de autorizar o deploy automático da branch de homologação.
- Se houver falha, restaurar a versão anterior do Worker; sem necessidade de rollback de esquema.
