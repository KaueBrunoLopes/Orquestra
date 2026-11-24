# Vértice — Nova fase | Operação integrada de salão, pedidos e cozinha

**Status:** levantamento de requisitos em andamento. **Rodadas concluídas:** 1, 2 e 3. **Próxima etapa:** entrevista — Rodada 4 (equipe, equipamentos, configurações e planos comerciais). **Implementação:** NÃO INICIADA. **Lançamento em produção:** PAUSADO por decisão do proprietário.

## 1. Objetivo e compatibilidade

Evoluir o Vértice de atendimento NFC/chamados para uma operação integrada, com:
- painel do garçom em aparelho móvel com mapa de mesas, cadeiras e tomada de pedidos;
- painel da cozinha com fila digital, opção de impressão manual/automática, andamento da produção e notificação de pedido pronto;
- salão recebendo atualização em tempo real de pedidos prontos por mesa;
- cardápio interno compartilhado como fonte única dos itens disponíveis ao garçom e ao NFC;
- comanda e conta por mesa e, quando aplicável, por cadeira;
- recursos e permissões configuráveis conforme o restaurante.

**Invariante obrigatório:** não alterar ou desativar os fluxos existentes de abertura NFC, chamados de garçom, pedido de conta, solicitações rápidas, identificação opcional de clientes, isolamento entre restaurantes, sessões, filas ou notificações sem decisão explícita, testes de regressão e estratégia de migração aditiva. Chamados operacionais são diferentes de itens de consumo e não devem ser lançados como venda automaticamente.

## 2. Rodada 1 — decisões confirmadas pelo proprietário

| Tema | Definição aprovada |
| --- | --- |
| Quem registra pedidos | Configurável por restaurante: somente garçom, somente cliente via NFC ou ambos |
| Cadeiras | Mapa visual e modo simples numerado; **Rodada 3 definiu desenho automático a partir da quantidade**, substituindo a hipótese de posicionamento livre |
| Cozinha | Recebimento configurável por restaurante: fila unificada ou setores |
| Comanda | Valor acumulado por mesa e individualização por cadeira |
| Impressão | Operação 100% digital, impressão manual e automática, configuráveis |

## 3. Rodada 2 — decisões confirmadas pelo proprietário

| Tema | Definição aprovada |
| --- | --- |
| Pedido iniciado via NFC | Vinculado **somente à mesa**, sem obrigar seleção de cadeira pelo cliente |
| Aprovação do pedido NFC | Configurável: confirmação pelo garçom ou encaminhamento automático à cozinha |
| Etapas da cozinha | Restaurante personaliza o fluxo de produção; preservar marcos técnicos de rastreamento (a especificar) |
| Cardápio | Categorias, produtos, fotos, preços e descrições **somente**; adicionais, variações, combos, estoque e ficha técnica NÃO fazem parte do escopo aprovado |
| Funcionários | Perfis e permissões configuráveis por função; autenticação/autorização por papel a especificar |
| Equipamentos | Painel digital, impressão manual e automática; opções configuráveis por restaurante e dependentes de viabilidade técnica de hardware |
| Comanda/pagamentos | Calcular valores, dividir, aplicar descontos e registrar pagamentos realizados **externamente**. Não implica processar cartões, PIX, emitir documentos fiscais ou integrar PDV |
| Comercialização | Planos por pacote, com módulos adicionais opcionais |

## 4. Regras arquiteturais propostas — ainda dependem de validação

1. Fonte única de produtos, pedidos, itens, estágios, preços e pagamentos externos; visões e permissões próprias para garçom, cozinha, salão, caixa e NFC.
2. Pedido NFC permanece em **consumo coletivo da mesa**, sem cadeira vinculada (Rodada 3); a eventual distribuição do valor coletivo no fechamento será tratada como rateio financeiro, **não** como alteração retroativa da autoria do pedido. Itens lançados pelo garçom podem pertencer à cadeira numerada.
3. Transições semânticas mínimas para manter coerência entre painéis (recebido/em produção/pronto/entregue/cancelado), com subetapas personalizadas pelo restaurante e transições auditáveis, sem permitir que a customização suprima invariantes.
4. Pedido pronto não significa entregue; fechamento da mesa não pode ocultar consumos ainda não cobrados. Valores de itens do pedido devem ser capturados no lançamento, e mudanças de preços posteriores no catálogo não podem retroagir para pedidos já confirmados.
5. Impressão automática sem um canal estável/impressora compatível exige agente/serviço local ou solução homologada. Browser puro não garante impressão silenciosa universal. Falha de impressão nunca pode causar perda do pedido nem gerar duplicação de produção.
6. Planejar idempotência para envio de pedido, reconexão, fila, reimpressão e registro de pagamento, com isolamento por restaurante.
7. Separar configurações de módulos e contratos por pacote, sem impedir o funcionamento das funções legadas quando módulos de pedidos não forem contratados.
8. **Nenhum item deste tópico autoriza criação de D1 remoto, novas credenciais, deploy de nova feature ou alteração de produção antes de encerrar o levantamento e obter aprovação.**

## 5. Rodada 3 — decisões confirmadas pelo proprietário

| Tema | Definição aprovada |
| --- | --- |
| Comanda durante a refeição | Permanece aberta; garçom acrescenta itens e envia **novas rodadas** de pedidos, sem sobrescrever as anteriores |
| Cadeiras | Restaurante define **quantidade e números**; o mapa das cadeiras é **gerado automaticamente**, sem editor de posicionamento livre (esta decisão posterior prevalece sobre a ambiguidade da Rodada 1) |
| Produtos originados no NFC | Permanecem **sempre em consumo coletivo da mesa**. Não são atribuídos a cadeiras após o lançamento. O rateio de valores coletivos, se aprovado, será operação financeira separada |
| Andamento de produção | Cada item ou grupo de itens pode ter andamento independente; salão recebe notificações de itens prontos, mesmo que os demais estejam em preparo |
| Cancelamento/alteração | **Qualquer garçom** pode alterar ou cancelar pedidos, **inclusive após o início de preparo**, sem aprovação obrigatória de gerente; a implementação deve preservar log, informar a cozinha e tratar concorrência/impacto financeiro |
| Observações | Campo textual **curto** de instruções de preparo, sem cálculo de acréscimo automático de preço |
| Impressão | Por setor, manual ou automática, com alerta de falha e recurso de reimpressão |
| Falha de internet | **Bloquear novos lançamentos** e alterações enquanto desconectado, até obter confirmação da conexão e do estado atualizado; não enfileirar pedidos localmente |
| Transferências | Garçom **autorizado** pode transferir itens/cadeiras ou mesa inteira, com histórico; não foi aprovado juntar mesas numa só conta |
| Pagamento e fechamento | Pagamentos parciais registrados, saldo remanescente visível; bloquear fechamento enquanto houver pendências. Gerente pode resolver exceções com rastreabilidade |

### 5.1 Regras de integridade derivadas das decisões (especificação técnica proposta, ainda não implementada)

1. **Rodadas aditivas:** uma comanda de mesa aberta aceita múltiplos envios; cada rodada, item e ação deve ter identificador e instante próprios, preços congelados no lançamento e idempotência para evitar cobrança ou produção duplicadas.
2. **Cadeira versus consumo coletivo:** itens do garçom podem referenciar uma cadeira numerada ou a mesa. Itens enviados pelo NFC ficam classificados como **coletivos**, sem conversão posterior em pedido individual. Rateio de preço na conta não altera o vínculo original.
3. **Mapa automático:** quantidade de cadeiras definida por mesa; layout visual gerado a partir desse número e opção de lista simples. Renumeração com comanda ativa precisa preservar referências antigas e não alterar autoria/contas retroativamente.
4. **Produção personalizada com marcos estáveis:** configuração de estágios visuais e fluxo por setor não pode apagar os fatos mínimos `recebido`, `em preparação`, `pronto`, `entregue` e `cancelado`. A condição `pronto` não significa `entregue`.
5. **Alteração/cancelamento após preparo:** deve ocorrer como operação auditável (autor, motivo se exigido, estado anterior, instante, impacto no valor), emitir comunicação imediata à cozinha, tratar disputa com mudança de estado simultânea e impedir que um ticket já cancelado seja silenciosamente entregue. Regra para cobrança de produção iniciada ainda precisa de confirmação na entrevista.
6. **Impressão resiliente:** cada tentativa de impressão e reimpressão deve ser identificada; falha não remove pedido da tela nem dispara produção duplicada. Impressão automática silenciosa pode exigir agente local ou hardware homologado, não sendo garantida por navegador puro.
7. **Internet indisponível:** proibir inclusão, edição, cancelamento e transferência enquanto sem conectividade confirmada; após reconectar, atualizar o estado no servidor antes de permitir qualquer mudança. Não criar fila offline invisível.
8. **Dinheiro e fechamento:** pagamentos externos parciais registrados não equivalem a transação processada pelo Vértice; saldo auditável, operação de exceção gerencial identificada e vedação de encerramento inconsistente.
9. **Legado intacto:** manter botões NFC de garçom/conta, solicitações rápidas, identificação facultativa e eventos operacionais. O novo pedido de conta pode iniciar fechamento financeiro, mas **não** deve liberar a mesa automaticamente enquanto houver saldo ou itens pendentes; este detalhe exige reconciliação e testes de regressão.

## 6. Rodada 4 — assuntos ainda abertos

- Identidade individual de funcionários: login próprio, identificação simplificada de dispositivo ou PIN, recuperação, troca de turno, revogação e limites de dispositivos.
- Matriz de permissões: quem vê preços, concede desconto, transfere, cancela após preparo, marca pronto/entregue, registra pagamento, opera impressora, configura cardápio e gerencia equipe; distinguir política da função e permissão excepcional.
- Administração por restaurante: número de mesas/cadeiras, categorias/produtos/preços/fotos, setores, estágios, habilitação por módulo, políticas NFC, reimpressão, notificações, horários e disponibilidade.
- Impressão: impressoras térmicas 58/80 mm, rede ou USB/Bluetooth; computador/serviço local sempre ligado, mobilidade, falha sem papel, filas por setor, layout de ticket, prioridades, confirmação e duplicatas.
- Comercialização: pacotes, cobrança por restaurante/unidade, usuário, mesa, impressora ou volume; implantação/hardware, limites de uso, suporte, operação sazonal e futura integração de PDV como recurso não aprovado.
- Pendências operacionais posteriores: preço e cobrança de prato já em preparo cancelado; o que constitui pendência de encerramento; pagamento de consumo coletivo; mudança de quantidade de cadeiras com mesa ocupada; retorno à rede após fechamento; eventos de status personalizados e garantias operacionais.

## 7. Próximos artefatos (ainda não implementados)

## 6. Próximos artefatos (ainda não implementados)

Após as Rodadas 3+ e aprovação formal: documento de requisitos versionado, matriz de perfis/permissões, estados e transições, modelo de dados aditivo, limites de impressão e dispositivos suportados, fluxos por tipo de pedido, wireframes de painéis e mapa de cadeiras, decisões de UX, testes de regressão e plano comercial em pacotes.

**Regras de governança:** usar branch dedicada, PRs pequenos, testes locais e homologação. Manter `main` preservada e os gates de lançamento fechados; o lançamento permanece pausado até decisão expressa posterior.
