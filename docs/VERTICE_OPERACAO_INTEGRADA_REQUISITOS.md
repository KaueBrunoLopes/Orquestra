# Vértice — Nova fase | Operação integrada de salão, pedidos e cozinha

**Status:** levantamento de requisitos em andamento. **Rodadas concluídas:** 1 e 2. **Próxima etapa:** entrevista — Rodada 3. **Implementação:** NÃO INICIADA. **Lançamento em produção:** PAUSADO por decisão do proprietário.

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
| Cadeiras | Dois modos: mapa/desenho visual das posições e modo simples de numeração |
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
2. Pedido NFC por mesa não identifica cadeira/pessoa automaticamente. O garçom poderá precisar vincular itens manualmente a cadeiras, caso isso seja autorizado na Rodada 3.
3. Transições semânticas mínimas para manter coerência entre painéis (recebido/em produção/pronto/entregue/cancelado), com subetapas personalizadas pelo restaurante e transições auditáveis, sem permitir que a customização suprima invariantes.
4. Pedido pronto não significa entregue; fechamento da mesa não pode ocultar consumos ainda não cobrados. Valores de itens do pedido devem ser capturados no lançamento, e mudanças de preços posteriores no catálogo não podem retroagir para pedidos já confirmados.
5. Impressão automática sem um canal estável/impressora compatível exige agente/serviço local ou solução homologada. Browser puro não garante impressão silenciosa universal. Falha de impressão nunca pode causar perda do pedido nem gerar duplicação de produção.
6. Planejar idempotência para envio de pedido, reconexão, fila, reimpressão e registro de pagamento, com isolamento por restaurante.
7. Separar configurações de módulos e contratos por pacote, sem impedir o funcionamento das funções legadas quando módulos de pedidos não forem contratados.
8. **Nenhum item deste tópico autoriza criação de D1 remoto, novas credenciais, deploy de nova feature ou alteração de produção antes de encerrar o levantamento e obter aprovação.**

## 5. Rodada 3 — decisões ainda em aberto

Entrevista a detalhar e confirmar:
- quando enviar pedido à cozinha: confirmação total, parcial ou por item; múltiplas rodadas de consumo;
- desenho, criação, remoção e renumeração de cadeiras e conservação de posição durante uma ocupação;
- tratamento de pedido NFC sem cadeira, atribuição manual posterior e divisão de valores;
- mudanças, cancelamento e estorno com ou sem preparo, aprovações e trilha de auditoria;
- papel de cozinha, garçom, gerente e caixa nos status, retirada e entrega;
- canais, filas, equipamentos e falhas de impressão, reimpressão e política de repetição;
- perda de conexão e continuidade operacional em celular, painel e impressora;
- transferências, fusão/divisão de mesas/comandas, pagamentos parciais e bloqueio de encerramento em aberto;
- regras de observação do item e indisponibilidade com cardápio básico sem adicionais;
- fluxo dos chamados legados e a interação entre pedido de conta por NFC e comanda financeira.

## 6. Próximos artefatos (ainda não implementados)

Após as Rodadas 3+ e aprovação formal: documento de requisitos versionado, matriz de perfis/permissões, estados e transições, modelo de dados aditivo, limites de impressão e dispositivos suportados, fluxos por tipo de pedido, wireframes de painéis e mapa de cadeiras, decisões de UX, testes de regressão e plano comercial em pacotes.

**Regras de governança:** usar branch dedicada, PRs pequenos, testes locais e homologação. Manter `main` preservada e os gates de lançamento fechados; o lançamento permanece pausado até decisão expressa posterior.
