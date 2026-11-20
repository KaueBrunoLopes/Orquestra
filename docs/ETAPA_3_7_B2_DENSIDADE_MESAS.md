# ORQUESTRA — Etapa 3.7-B2 · Densidade adaptativa de mesas

**Aprovado:** opção C — modos confortável e compacto, modo automático e alteração manual por restaurante, preservando todos os fluxos de atendimento.

## Comportamento

- **Automático (padrão):** até 12 mesas mostra o card confortável já aprovado. A partir de 13 mesas mostra o card retangular compacto.
- **Confortável:** força os cards grandes, independentemente do número de mesas.
- **Compacto:** força cards de aproximadamente 140 × 64 px, independentemente do número de mesas.
- Os três modos podem ser escolhidos no próprio **Mapa do salão** e na tela **Configurações**.
- A escolha fica salva no D1 **por restaurante** e é compartilhada pelos dispositivos autenticados; não depende de localStorage do navegador. O texto no mapa informa o modo em uso, inclusive quando automático.
- Os compactos mostram **número**, **ícone/cor do status** e **tempo de espera apenas quando há chamado pendente**. Sem chamado, não inventam um tempo de espera; detalhes e ações continuam no modal de clique.
- A prioridade de cor é: bloqueada → conta → garçom → ocupada → livre. Para chamados pendentes, o contador compacto usa o chamado mais prioritário da mesa (conta antes de garçom). A fila da direita conserva a prioridade da API.
- O mesmo botão `Atender chamado` e a confirmação do pedido de conta permanecem; não há alterações no WebSocket, D1 de chamados, sessão ou URL NFC.
- Layout mobile de duas colunas no modo compacto quando houver largura; uma coluna em celulares muito estreitos, com foco visível, textos acessíveis e movimento reduzido.

## Armazenamento e isolamento

Migração aditiva `database/migrations/0007_restaurant_table_view_mode.sql`: nova coluna `restaurant_settings.table_view_mode` (enum `AUTO`, `COMFORTABLE`, `COMPACT`, padrão `AUTO`). Não altera outras tabelas.

O mesmo endpoint autenticado `GET/PATCH /api/v1/restaurant/settings` foi estendido. O PATCH permite atualizar **somente `tableViewMode`** ou **somente o par de preferências sonoras**, para não sobrescrever dados alterados em outro dispositivo. Tanto leitura quanto escrita usam `restaurantAuth(req,db)` e `auth.restaurant_id`.

Nenhum endpoint adicional, permissão nova, consulta de dados de outros restaurantes, segredo ou banco de produção.

## Evidências e aceite

- Node: limite 12/13, precedência dos modos manuais, tempo decorrido, status, modal e regressão de atendimento.
- SQLite: esquema completo com migrações 0001–0006, nova coluna 0007, default, validação enum, isolamento entre dois restaurantes, integridade das URLs NFC e chaves estrangeiras.
- CI principal e CI antes do deploy incluem o novo teste SQLite.
- Aceite visual: entrar em restaurante homolog com 3 mesas (Auto=Confortável); testar Auto com 13+ mesas se houver ambiente descartável; forçar Compacto em restaurante pequeno e Confortável no grande; recarregar e entrar em outro dispositivo; abrir mesa compacta com chamado e concluir. Não alterar dados de clientes reais.

Branch de integração: `chore/homolog-cloudflare`, nunca `main`. Publicação exclusiva Cloudflare `orquestra-homolog`. O aceite visual depende de conferência na interface autenticada.
