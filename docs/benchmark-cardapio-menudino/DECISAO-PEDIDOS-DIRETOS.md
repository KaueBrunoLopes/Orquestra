# Requisito do proprietário — cardápio com pedidos diretos
Data: 08/12/2026. Complementa e prevalece sobre as hipóteses de escopo consultivo do README deste benchmark. O proprietário solicitou explicitamente estética fiel à referência Tom's Chef/MenuDino e pedido pelo celular com entrada direta na cozinha e na conta. Não autoriza implantação nesta etapa.

## Experiência
- Preservar estética/layout de referência, com cores e logo do restaurante, busca, categorias sticky, linhas compactas com fotos, detalhe, quantidade, observação, sacola fixa e confirmação explícita. Não introduzir checkout delivery, endereço, frete ou pagamento online obrigatório.
- NFC/QR identifica mesa; sessão e ocupação válidas são obrigatórias. O consumidor escolhe produtos, revisa quantidade e total, confirma, recebe recibo confirmado pelo servidor. Novas rodadas acumulam na mesma comanda da ocupação. O saldo financeiro é calculado no backend.
- Configuração por restaurante: menu nativo + pedidos + equipe + KDS + financeiro conforme entitlement e configuração existentes. Usar order_mode NFC ou BOTH e nfc_needs_approval=false para envio direto, sem aprovação humana. BOTH é recomendação para manter pedido de garçom, não decisão de ativação global. Preservar modo consultivo nos demais restaurantes. Não alterar flags de produção nesta etapa.
- Se aprovação for configurada, mostrar status pendente corretamente e não prometer entrada direta. Se KDS ou financeiro não estiver disponível, não comercializar o fluxo completo como ativo; validar pré-requisitos no onboarding.
- Não expor conta integral ou pedidos de outros clientes na sessão pública: o endpoint atual não retorna esses dados. Pedido NFC hoje é coletivo (seatNumber=null); cadeira individual pelo cliente requer decisão e alteração explícita de autorização, não habilitar por engano.
- Complementos, adicionais pagos, promoções e acompanhamento individual de preparo são extensões não confirmadas como disponíveis ao consumidor no contrato auditado. Implementar em fases, com regras de preço/snapshot e privacidade.

## Reuso confirmado no SHA 3c27af3e171833b2b510b35b9068d0642400f4d3
- apps/web/src/shared/OrderComposer.tsx: contexto, linhas de pedido, quantidade, nota, chave de idempotência, revisão, proteção contra duplo envio e timeout, confirmação. Refatorar UI para selecionar diretamente do detalhe e compartilhar o mesmo controlador, sem criar motor paralelo. Manter staffView.
- services/api/src/routes/verticeOrderRoutes.ts: GET /api/v1/public/tags/:tag/vertice/orders/context, POST /api/v1/public/tags/:tag/vertice/orders/rounds; origin NFC e sessão vinculada à tag; contexto do cliente não oferece seatCount ou consumo alheio.
- services/api/src/domain/verticeOrders.ts: NFC com nfcNeedsApproval=false gera estado RECEIVED; com true gera AWAITING_APPROVAL; preço e estado não são aceitos do cliente; assento individual NFC rejeitado.
- services/api/src/domain/verticeOrderRepository.ts: batch D1 grava check, rodada e itens no mesmo domínio; revalida tenant, autorização, ocupação, flags, versão, catálogo; snapshot de preço, roteamento por estação, fluxo KDS, evento sync.required; idempotência. Não duplicar gravação para a cozinha ou caixa.
- services/api/src/domain/verticeKitchen.ts e apps/web/src/restaurante/StaffKitchen.tsx: fila inclui RECEIVED, IN_PREPARATION, READY, CANCELLED; agrupa por rodada/setor; atualização via stream; encaminhamento por setor configurável.
- services/api/src/domain/verticeFinance.ts, verticeBasicSettlement.ts e apps/web/src/restaurante/StaffFinance.tsx: snapshot de conta, efeitos financeiros e saldo; conferir lançamento/ajustes no teste integrado e não somar duas vezes na UI. Conta operacional não significa pagamento automático.
- Não foi testado em runtime nesta tarefa. A estética exata continua bloqueada por ausência de capturas reais do Tom's Chef; wireframes do benchmark não são screenshots.

## Gates de homologação adicionais
1. NFC válido, ocupação ativa, modo BOTH/NFC, aprovação desligada; cliente confirma pedido com 2 itens de setores distintos. Uma rodada e os itens aparecem nos setores corretos em RECEIVED sem ação intermediária, com mesa, quantidade, observação e snapshot de preço.
2. Mesmos itens contabilizados uma única vez na comanda/caixa; verificar efeitos financeiros, subtotal e saldo contra preço do servidor. Segunda rodada acumula; pedido simultâneo do garçom não é perdido.
3. Aprovação ligada: não entra em produção/consumo cobrado antes da aprovação; validar transição e comunicação ao cliente.
4. Duplo toque, timeout/retry, perda de internet, reconexão, alteração de preço, esgotado e fechamento de ocupação: sem duplicação, sem falsos sucessos; pedidos incertos mantêm a mesma chave.
5. Dois celulares na mesma mesa: conflito de revisão tratado sem perder silenciosamente o rascunho; recarregar contexto e reconfirmar quando necessário. Mesa/tenant diferente não recebe pedido nem vê dados privados.
6. Cancelamento, desconto, pagamento e fechamento seguem regras existentes. Cozinha e caixa ressincronizam após reconexão; medir latência real, alvo sugerido <=2s em conexão saudável, não garantia.
7. Modo consultivo, modo externo, cardápio desligado, chamada do garçom, conta e clube preservados. Modo WAITER não aceita NFC; tags bloqueadas rejeitadas.
8. Antes de alterar produção: capturas diretas de referência, implementação em branch separada, CI SHA exato, testes mobile/iOS e E2E cruzando NFC/KDS/caixa, backup/rollback conforme alterações e aprovação do proprietário.
