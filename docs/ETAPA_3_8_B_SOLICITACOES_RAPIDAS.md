# ORQUESTRA — Etapa 3.8-B: solicitações rápidas configuráveis

**Data de referência:** 20/11/2026.  
**Destino:** somente branch `chore/homolog-cloudflare`; produção/`main` e `TOORU_LP` intocados.  
**Versão anterior:** 3.8-A — informações úteis e redes sociais.
**Próximo pacote planejado:** 3.8-C — avaliação Google pós-conta (não implementado aqui).

## 1. Decisões operacionais

- O restaurante gerencia até **12 opções** de pedido, inicia com quatro sugestões desativadas (**Água, Guardanapos, Talheres, Gelo**), pode ativar/desativar, renomear, incluir outras opções, excluir e ordenar.
- O cliente **não digita solicitações livres** e não precisa de cadastro, pagamento ou dados pessoais; usa a sessão NFC atual.
- Somente itens habilitados são devolvidos pelo GET público da tag. A opção **Solicitações rápidas** aparece como o **quarto cartão principal** da tela NFC, com ícone, descrição e acesso ao mesmo painel de seleção, apenas quando há pelo menos um item ativo; **Informações e redes sociais** permanece como acesso secundário.
- Um chamado rápido pertence à **ocupação de uma mesa e a um item**. Enquanto estiver pendente, cliques simultâneos de dois celulares da mesma mesa **compartilham o mesmo chamado**; itens diferentes podem permanecer pendentes juntos.
- O atendimento reabre a possibilidade de pedir novamente o mesmo item, ainda durante a ocupação.
- **Prioridade:** Conta (BILL) > Garçom (WAITER) > Rápidos (QUICK); dentro de cada grupo, ordem por criação. Mantém o posicionamento privilegiado de pedidos de conta.
- A equipe atende pela fila lateral ou clicando na mesa; a conclusão de um rápido **não libera a mesa**. A conclusão da conta libera a mesa e encerra **também** todos os rápidos pendentes.
- Nenhum histórico visível “Suas solicitações” é reintroduzido na home NFC; o cliente vê o estado agregado por item na folha contextual e somente seus registros na consulta autenticada.

## 2. Modelo D1 aditivo sem reconstruir service_requests

Migração `database/migrations/0009_quick_service_requests.sql`:

- `restaurant_quick_catalog`: `restaurant_id` chave primária/FK, JSON validado de até 6 KB, `version` para edição otimista, timestamp.
- `quick_requests`: `restaurant_id` + `table_session_id` com FK composta; `item_id` estável; `item_label` histórico (snapshot), status PENDING/ATTENDED/CLOSED, `retention_month`, datas de conclusão/encerramento, operador que concluiu.
- `one_pending_quick_per_item`: índice único parcial `(table_session_id,item_id) WHERE status='PENDING'`, proteção D1 de concorrência.
- `quick_request_participants`: clientes associados à mesma solicitação (somente da mesma ocupação/tenant); o cliente visualiza apenas suas participações e agregados `pendingItems` do próprio espaço, sem IDs ou informações de outros celulares.
- `quick_request_events`: trilha CREATED/ATTENDED/CLOSED e FK que permite expurgo coerente.
- Índices de fila, pesquisa e retenção. A migração **não altera** a tabela original `service_requests`, o CHECK WAITER/BILL, tags NFC, sessões existentes, emails, identidade, links permanentes nem permissões.

## 3. Contrato HTTP (prefixo /api/v1)

### Operador do restaurante — cookie `tooru_rest`
- `GET /restaurant/quick-catalog` → `{items,version}`, protegido por `restaurantAuth`, sempre filtrado pelo tenant da sessão.
- `PUT /restaurant/quick-catalog` com `{items,version}`, valida 0–12 itens e campos (id, label 2–42, enabled), nomes/IDs únicos, comprimento e caracteres de controle. Controle otimista de versão; respostas 422 (inválido), 409 (edição concorrente). Log de auditoria registra apenas contagens e versão, nunca nomes ou detalhes pessoais.
- `GET /restaurant/dashboard`: fila unificada com `type:'QUICK'`, `itemId`, `itemLabel` somente nos rápidos. Indicadores, contagens por mesa e aviso de atividade da mesa consideram rápidos.
- `POST /restaurant/quick-requests/{qreq_id}/complete`: exige sessão operacional ativa; valida tenant, ocupação aberta e PENDING; grava `ATTENDED`, trilha e evento `sync.required`; **não** libera mesa.
- `GET /restaurant/history?month=...` e exportação CSV existente incluem `tipo=QUICK` e coluna `item`, com o mesmo limite, prazo e filtro por tenant.

### Cliente NFC — cookie `tooru_client`, tag exata
- `GET /public/tags/{publicTagId}` inclui `quickItems`: somente IDs e nomes habilitados no restaurante vinculado.
- `GET /public/tags/{publicTagId}/quick-requests` retorna `requests` do próprio cliente associado e `pendingItems` agregados à ocupação (IDs dos itens, sem identidade de outros celulares).
- `POST /public/tags/{publicTagId}/quick-requests` com `{itemId}` e header **`Idempotency-Key`**. A API valida sessão NFC/epoch/tenant, catálogo habilitado (inclusive no momento da escrita SQL), rate limit, unicidade pendente no D1 e participante. Resposta fornece `requestId`, status e `sharedOperationalRequest` sem expor outros clientes.
- Idempotência permanece funcional inclusive após posterior desativação da opção. Nenhum novo token ou cadastro do consumidor.

## 4. Real-time, manutenção e exceções

- Usa o **mesmo** outbox, contador por restaurante e Durable Object/WebSocket já existente com evento `request.created` e `type:'QUICK'`. O reducer aceita `itemLabel/itemId`, atualiza a fila e contador; o alerta sonoro preserva as preferências do operador.
- Conclusão de rápido e fechamento/revogação de mesa usam `sync.required`, forçando leitura da fonte de verdade D1.
- Ações existentes (BILL, liberar mesa individualmente/em massa, suspender restaurante) encerram rápidos pendentes com motivo e evento, sem remover histórico. O bloqueio de tags mantém os controles de sessão existentes; a desativação de opção impede novos pedidos, mas **não apaga os pedidos abertos**.
- Cron mensal aplica a mesma regra `purgeCutoff` e `canPurge` a rápidos concluídos/encerrados, com exclusão em cascata dos participantes/eventos. Auditoria continua com retenção de 30 dias.
- Admin: contadores gerais consideram rápidos; verificação de integridade D1 inclui novas relações. Não alegar conformidade LGPD nem disponibilidade 24 h com base nesses indicadores.

## 5. Segurança, validação e limites

- Não é um cardápio transacional. Água/gelo/talheres são **solicitações de atendimento**, não ordens com cobrança ou confirmação de estoque. A equipe gerencia atendimento manualmente.
- Sem conteúdo digitado pelo consumidor, dados do cliente, notas, pagamento ou redes sociais enviados nos chamados.
- Testes de integração SQL e Node: duplo clique/dois celulares, idempotência, pendência única por item, múltiplos itens, isolamento entre dois restaurantes, prioridades, WebSocket e som, fechamento BILL/manual/em massa/suspensão, reabertura após atendimento, histórico, exportação e expurgo.
- Testes de UX: habilitar/ordenar no restaurante, abrir NFC, enviar Água em dois celulares, verificar um único item na fila, atender, solicitar outra vez, pedir conta com outro rápido pendente e garantir que ambos sejam encerrados. Validar iOS/Android, tablet e desktop.
- CI PR, CI pós-merge, testes SQLite, TypeScript, build, migração `0009` no **D1 de homologação somente** e deploy Worker. **Não publicar em produção antes do aceite funcional.**

## 6. Pendências posteriores (roadmap preservado)

- 3.8-C: convite neutro de avaliação no Google após fechar a conta, sem filtrar clientes e respeitando revogação das sessões.
- 3.8-D: aceites de jornada inteira e regressão E2E.
- 4.1–4.4: MFA, isolamento real, Access/WAF, backup externo/restauração, LGPD, NFC físico/QR com URL estática, escala, custos, observabilidade e piloto autorizado.
