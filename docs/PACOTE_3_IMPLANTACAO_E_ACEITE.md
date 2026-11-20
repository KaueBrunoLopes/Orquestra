# ORQUESTRA — Pacote 3 | Fluxo de atendimento

**Escopo pactuado:** ID 3.1 — **Visualizando cardápio** e ID 3.2 — **Fluxo de atendimento**. Nenhum redesign, nenhuma alteração em URLs permanentes NFC, MFA, limitação de dispositivos ou retenção.

## 3.1 — Visualizando cardápio (informativo, não é chamado)

- O toque **explícito** no botão/ligação **Ver cardápio** abre o cardápio externo normalmente e envia um registro informativo de atividade; falha no registro não impede abrir o cardápio.
- Uma só atividade por **ocupação de mesa**, atualizada pelo clique em qualquer tag NFC ativa **daquela mesa**. Não cria chamados `WAITER` nem `BILL`, não aciona som nem exige marcar **Atendido**.
- O card do restaurante exibe **Visualizando cardápio** durante **120 segundos** após o último clique válido; o indicador desaparece automaticamente no relógio da UI, sem escrita de expiração no D1.
- **Encerramento antecipado:** assim que um chamado de garçom ou conta é iniciado, o indicador do cardápio desaparece. Após o atendente concluir o chamado, **não reaparece**, mesmo se ainda estiver dentro dos 120 segundos. Se o cliente abrir o cardápio novamente, inicia nova atividade informativa, sujeita ao mesmo critério.
- Ordem visual: **Bloqueada** > **Chamado pendente** > **Visualizando cardápio** > **Ocupada** > **Livre**. O destaque de chamados reais não é perdido.
- O evento `menu.viewed` atualiza o snapshot via WebSocket somente quando versão/evento/ocupação são coerentes; em inconsistência, sincroniza com D1 e consulta a outbox recente. Não há polling novo.
- O endpoint `POST /api/v1/public/tags/:publicTagId/menu-view` só autoriza sessão NFC ativa da tag solicitada, ocupação ainda aberta, mesma unidade, mesa e restaurante ativos, tag não bloqueada/substituída e cardápio configurado; limitador independente (**8 cliques/minuto por sessão**) para não consumir o rate limit dos chamados.
- Não grava dados pessoais, URLs externas, identificadores de pessoas ou rastreamento contínuo. Trata-se de **interação recente**, não prova de que alguém permaneça lendo o cardápio.

## 3.2 — Atendimento, liberação e encerramento

- **WAITER** e **BILL** continuam independentes enquanto pendentes; fila prioriza BILL e FIFO por categoria.
- Atender garçom: marca somente o pedido como **ATTENDED**; mesa e conta pendente permanecem.
- Atender a conta: nova confirmação operacional explicita o impacto. Se confirmado, transação D1 marca a conta **ATTENDED**, encerra outras solicitações pendentes **CLOSED**, registra um evento `CLOSED` por chamado encerrado, libera a ocupação e revoga sessões NFC dessa ocupação.
- Exibe mensagem de sucesso ao operador: mesa liberada e demais pendências encerradas.
- **Liberação manual** mantém confirmação e motivo obrigatório, encerra pendências e revoga sessões NFC, com mensagem visual de sucesso.
- Página NFC antiga de ocupação encerrada permanece inválida; nova visita precisa reabrir outra ocupação pela tag. A nova ocupação não herda os eventos de cardápio da ocupação anterior (ID distinto).
- Bloquear uma tag impede aquele acesso, sem bloquear as outras tags da mesma mesa; bloquear a mesa impede todas.
- Nenhuma alteração no fluxo de troca de senha, MFA, auditoria/admin ou limite de três dispositivos operacionais.

## Banco e deploy

- **Sem migração de schema:** o indicador utiliza os eventos `menu.viewed` na `event_outbox` já existente, associados ao identificador da ocupação (`occupancyId`). Nenhuma coluna, tabela ou índice novo é necessário.
- Um único SELECT por snapshot do dashboard agrega por ocupação os eventos dos **últimos 120 s** do restaurante autenticado; a resposta projeta `menu_viewed_at` por mesa, mas **não** persiste um campo novo em `table_sessions`. Não há polling adicional.
- A outbox possui expurgo dos eventos entregues após 2 dias; o indicador é temporário na UI e não requer limpeza adicional. Nenhuma identidade do cliente entra no payload.
- **Motivo da escolha:** a tentativa inicial de migração no workflow falhou com Cloudflare `7403` (token de deploy sem acesso D1 administrativo). O workflow não publicou o Worker nessa tentativa. A revisão posterior removeu a migração, preservando o token e os direitos atuais.
- **Custo residual:** o SELECT adicional lê eventos recentes da outbox em D1; avaliar contagem de linhas/latência quando houver volume real antes de criar índices, caches ou novas permissões.
- O deploy segue as proteções existentes para `orquestra-homolog`, sem tocar `main` ou D1 de produção.

## Provas automatizadas

- `npm run typecheck`, `npm test`, testes Python/SQLite existentes e `npm run build -w apps/web`.
- `services/api/test/pacote3_atendimento.test.ts`: janela 0–119.999 ms, expiração em 120 s, prioridade do chamado, evento por ocupação, conflito de versão, clique no link, confirmação de conta.
- `services/api/test/pacote3_fluxo_test.py`: schema D1 **real** aplicado localmente, SQL real de outbox contra duas unidades, várias tags em uma mesa, bloqueios de tag/mesa e cardápio ausente, fechamento de conta que marca outros chamados CLOSED com eventos, revoga clientes e deixa nova visita sem atividade herdada.
- Limite: SQLite local + CI não provam navegador autenticado ou latência real do Worker/D1.

## Aceite manual — 4 jornadas principais

1. **Cardápio temporário:** acesse um link NFC de um restaurante fictício com cardápio, clique em Ver cardápio. Verifique o link externo e o indicador da mesa no portal do restaurante (com até 2 min de duração). Não deve haver chamado/alarme. Após 2 min, o indicador some sozinho.
2. **Prioridade de chamados e desaparecimento do cardápio:** durante o indicador, chame garçom e verifique que **Visualizando cardápio** desaparece. Atenda o garçom; a mesa continua ocupada, mas o indicador **não retorna**. Em nova jornada, chame garçom e conta; os dois chamados aparecem na fila, conta primeiro. Atender o garçom não libera a mesa.
3. **Conta e sessões:** clique Atendido na conta, confirme o aviso. Todos os pendentes da ocupação encerram, mesa fica livre, histórico registra conta atendida e demais encerrados, sessões NFC antigas não podem enviar novos chamados. Aproximar a tag para nova visita gera ocupação limpa.
4. **Múltiplas tags e bloqueio:** uma mesa com duas tags, use uma para cardápio e confira status compartilhado. Bloqueie somente essa tag no admin: ela não pode registrar atividade/chamado, mas a segunda continua ativa. Verifique isolamento em outra mesa/restaurante sem falsos indicadores.

**Aceite de implantação:** PR de correção aprovado + CI completo + deploy Worker de homologação comprovado, **sem novas migrações**. Não marcar jornadas manuais como aprovadas sem execução no navegador.

**Dependências de produção ainda pendentes:** backup/restore, Cloudflare Access/WAF, carga/observabilidade e validação real NFC iOS/Android na [issue #27](https://github.com/KaueBrunoLopes/Orquestra/issues/27).
