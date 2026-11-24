# VÉRTICE — Documento-mestre de produto e decisões aprovadas

**Versão:** 1.0 — congelamento de escopo em 24/11/2026  
**Situação:** 41 decisões das Rodadas 1–5 + três regras complementares **aprovadas**; desenvolvimento autorizado **somente em ambiente separado de produção**.  
**Produto:** Vértice, da TOORU Soluções Empresariais. **Repositório:** `KaueBrunoLopes/Orquestra`.  
**Referências detalhadas:** [requisitos de todas as rodadas](./VERTICE_OPERACAO_INTEGRADA_REQUISITOS.md), [fluxos/arquitetura e planos de testes](./VERTICE_OPERACAO_INTEGRADA_ESPECIFICACAO_TECNICA_PLANO.md), [precificação/custos preliminares](./VERTICE_OPERACAO_INTEGRADA_PROPOSTA_COMERCIAL_CUSTOS.md) e [plano de recuperação/versão congelada](./VERTICE_MARCO_RECUPERACAO_PRE_EXPANSAO.md).

## 1. Visão e princípio de continuidade

Ampliar o produto atual (chamados NFC, gestão de mesas e informações ao cliente) para uma plataforma comercial modular: cardápio, tomada de pedidos, conta/comanda, KDS/cozinha, salão, equipe e registro financeiro. **Nenhuma funcionalidade existente deixa de funcionar por ausência de contratação de um novo módulo.** Módulos são configuráveis por restaurante e por plano; entitlements novos iniciam desligados.

O restaurante mantém suas rotas/placas NFC e cadastros. O atendimento novo deve compartilhar fonte única de produtos, mesas, ocupação, itens, estados, valores e eventos. A UI é adaptativa para celular de garçom, computador/tablet de cozinha, painel de salão e caixa/gestão. O KDS lê pedidos **digitalmente, sem exigir impressora**.

## 2. Matriz completa das decisões aprovadas

### Rodada 1 — 5 decisões

| ID | Tema | Decisão |
| --- | --- | --- |
| R1.1 | Origem dos pedidos | Restaurante configura somente garçom, somente NFC/cliente ou ambos |
| R1.2 | Mesas/cadeiras | Mapa visual e modo de lista numerada; a Rodada 3 determinou geração automática por quantidade |
| R1.3 | Cozinha | Fila central ou por setores, configurável |
| R1.4 | Comanda | Total por mesa e discriminação por cadeira |
| R1.5 | Impressão | Operação digital, manual e automática **em etapas distintas**; fase inicial manual, automática posterior (Rodada 4) |

### Rodada 2 — 8 decisões

| ID | Tema | Decisão |
| --- | --- | --- |
| R2.1 | Pedido NFC | Vinculado **somente à mesa**, sem identificar cadeira |
| R2.2 | Confirmação NFC | Configurável: garçom aprova antes de ir à produção ou envio automático |
| R2.3 | Produção | Etapas personalizáveis pelo restaurante, preservando marcos canônicos |
| R2.4 | Catálogo | Categorias, produtos, fotos, preços e descrições; **sem adicionais, variações, combos ou estoque** |
| R2.5 | Equipe | Perfis e permissões configuráveis por função |
| R2.6 | Impressão | Modo digital, manual e automático configuráveis, observando implantação por fases |
| R2.7 | Financeiro | Calcular/dividir/descontar e registrar pagamentos recebidos **fora** do sistema |
| R2.8 | Venda | Três pacotes progressivos com módulos adicionais opcionais |

### Rodada 3 — 10 decisões

| ID | Tema | Decisão |
| --- | --- | --- |
| R3.1 | Rodadas | Comanda fica aberta, garçom inclui novos itens em múltiplas rodadas |
| R3.2 | Cadeiras | Restaurante indica **número e quantidade**; layout visual é gerado automaticamente |
| R3.3 | NFC coletivo | Produto feito pelo NFC continua **consumo coletivo** da mesa |
| R3.4 | Itens da cozinha | Status por item/grupo, com notificação parcial ao salão |
| R3.5 | Cancelamento operacional | Qualquer garçom pode cancelar mesmo em preparo, com histórico e aviso à cozinha |
| R3.6 | Observação | Campo curto de preparo, sem alteração automática de valor |
| R3.7 | Impressão | Impressoras por setor, erros visíveis, reimpressão e fila persistente |
| R3.8 | Offline | Bloquear novos lançamentos sem internet; **sem fila local** de pedidos |
| R3.9 | Transferências | Garçom autorizado transfere itens/cadeiras/mesa inteira com histórico |
| R3.10 | Fechamento | Pagamentos parciais, saldo e bloqueio de fechamento enquanto houver pendências, com exceção gerencial registrada |

### Rodada 4 — 11 decisões

| ID | Tema | Decisão |
| --- | --- | --- |
| R4.1 | Identidade | Funcionário individual com PIN em aparelho autorizado; gerência autenticação reforçada |
| R4.2 | Permissões | Perfis de garçom/cozinha/caixa/gerência, ajustáveis e exceções por empregado |
| R4.3 | Cancelamento financeiro | Regra por restaurante, mas cancelamento de produção e ajuste do dinheiro são **eventos independentes** |
| R4.4 | Hardware | Impressoras homologadas; priorizar rede/USB; outros tipos depois |
| R4.5 | Etapas de impressão | Primeira entrega **manual**; automática em entrega posterior |
| R4.6 | Resiliência | Jobs de impressão persistentes, alerta, reimpressão auditada e seleção de reserva |
| R4.7 | Administração | Restaurante administra operação; TOORU configura implantação, integrações e plano |
| R4.8 | Cardápio | Cada alteração salva e validada é publicada **imediatamente** |
| R4.9 | Comercial | **Três pacotes** progressivos + módulos extras |
| R4.10 | Cobrança | Mensalidade por unidade, faixa de mesas e módulos |
| R4.11 | Equipamentos | TOORU ou cliente podem fornecer; implantação e hardware cobrados à parte |

**Observação adicional aprovada:** a cozinha **precisa ler e operar os pedidos em um painel digital KDS**, independente de impressão.

### Rodada 5 — 7 decisões

| ID | Tema | Decisão |
| --- | --- | --- |
| R5.1 | Pedir conta NFC | Avisar equipe e iniciar conferência; liberar somente depois de fechamento financeiro |
| R5.2 | Consumo NFC | Valor **dividido igualmente** entre participantes, sem reatribuir itens a cadeiras |
| R5.3 | Cadeiras ocupadas | Pode acrescentar cadeira; remover com consumo requer transferir itens antes |
| R5.4 | Descontos/estornos | Exclusivamente **caixa e gerente**, mesmo que garçom cancele preparo |
| R5.5 | Esgotado | Marcar produto como indisponível, bloquear pedidos novos e preservar antigos |
| R5.6 | Pronto/entrega | Ao marcar **pronto**, registrar entrega automaticamente; classificar como **presumida**, não prova física |
| R5.7 | Impressão e reimpressão | Permissão por perfil configurável, cada ação auditada |

### Três complementos aprovados pelo proprietário

1. **Quantidade do rateio:** caixa informa explicitamente o número **N** de participantes; divisão em centavos, distribuindo centavos residuais com algoritmo estável.
2. **Cobrança após cancelamento em preparo:** continua cobrável até ajuste financeiro realizado por caixa/gerente, segundo política e trilha de auditoria.
3. **Exceção de encerramento:** só gerente pode resolver saldo/pendência por lançamento explícito de baixa ou ajuste com justificativa, nunca apagando a diferença.

## 3. Contratos funcionais que protegem a operação

- **Fonte da verdade:** servidor/D1, com isolamento por restaurante e checagem de permissão em toda mutação. Snapshots de item guardam preço/nome/quantidade vigentes **no instante do pedido**.
- **Pedidos:** rodadas aditivas, idempotência e histórico. Alterações/cancelamentos geram eventos; não sobrescrever valor anterior silenciosamente.
- **Cozinha e salão:** etapas por item, com estados técnicos mínimos. `READY` cria registro de entrega `AUTO_ASSUMED` e alerta; jamais chamar isso de comprovação física.
- **Financeiro:** valores em **centavos inteiros**, ledger de movimentos imutáveis, pagamentos externos (sem integração bancária/fiscal), rateio coletivo igualitário sem alterar origem do item.
- **Garçom:** pode cancelar pedido em preparo, mas não estornar valor; transferência exige autorização específica.
- **Segurança:** PIN individual derivado e protegido, dispositivo autorizado, gerente autenticação reforçada, permissões no servidor e segregação entre restaurantes.
- **Catálogo:** produtos esgotados não podem ser pedidos; edição publicada imediatamente; cache não autoriza produto/preço antigo.
- **Impressão:** KDS sempre digital; impressão manual e reimpressão auditada. Impressão automática e agente local **fora da entrega inicial**.
- **Falha de conexão:** não aceitar pedido offline nem gerar duplicação ao reconectar.
- **Legado:** manter NFC, chamados WAITER/BILL, rápidos, cardápio externo onde não houver novo módulo, identificação opcional, Google Review, sessões, WebSocket e dashboard existentes.

## 4. Principal risco comprovado no código atual

Em `services/api/src/index.ts`, a conclusão de um chamado `BILL` chama transações que encerram `table_sessions`, outros chamados e sessões NFC (trecho de `/api/v1/restaurant/requests/:id/complete`). No modo de comandas, **concluir BILL deve apenas reconhecer/encaminhar a conferência**; a liberação tem de vir do fechamento financeiro autorizado. Verificar também liberação manual, liberação em massa, suspensão e exclusão de restaurante. **Nunca mudar o comportamento legado quando novo módulo estiver OFF.**

## 5. Pacotes comerciais — proposta ainda NÃO aprovada

| Pacote de estudo | Mensalidade para até 20 mesas | Implantação inicial | Inclusão planejada |
| --- | ---: | ---: | --- |
| Atendimento | R$ 149 | R$ 590 | Fluxos NFC e painel atual |
| Operação | R$ 299 | R$ 1.290 | Atendimento + cardápio + garçom + cozinha digital |
| Gestão | R$ 499 | R$ 2.590 | Operação + conta/caixa/financeiro e permissões avançadas |

Acréscimo **proposto**, não aprovado, de R$ 79/mês por faixa adicional de até 20 mesas. Hardware separado; impressão automática futura. Números modelados e hipóteses de custo encontram-se no documento comercial. **Não apresentar preços preliminares como compromisso de venda**.

## 6. Sequência de desenvolvimento autorizada

`P0` contratos, flags e salvaguardas → `P1` cardápio → `P2` staff/cadeiras → `P3` comandas e rodadas → `P4` KDS e salão → `P5` impressão manual → `P6` fechamento financeiro/BILL seguro → `P7` testes E2E e preparação comercial.

Cada fase deve passar por testes estáticos, unitários, integração com SQLite/D1 efêmero, simulação multi-tenant e CI. **Nunca fazer migrations remotas sem um mecanismo de recuperação D1 verificado**. Começar em branch isolada e PR; somente homologar quando a etapa e as salvaguardas estiverem aprovadas.

## 7. Marco de recuperação e limites

O **código antes da expansão** foi congelado no commit imutável `fc07f94b53234aa65406d5552fb7f45370431aed`, com branch localizadora `snapshot/vertice-pre-expansao-2026-11-24`. A versão de requisitos e seus SHA serão registrados no protocolo de recuperação.

Um commit Git restaura **código e documentação**, mas NÃO restaura registros D1, segredos, regras Access/WAF, estado de Workers/DO, uploads ou outros recursos Cloudflare. Time Travel do D1 Free mantém histórico por até **7 dias**; só exportação/backup externo validado fornece ponto independente duradouro. Até validar esse backup, **não afirmar que é possível restaurar exatamente todo o ambiente**. Nenhum restore foi executado.

## 8. Aceite

**Produto:** decisões funcionais aprovadas pelo proprietário na conversa de 24/11/2026.  
**Desenvolvimento:** autorizado exclusivamente para branches separadas e testes, sem publicação comercial.  
**Produção:** NÃO aprovada, `main` sem alterações e gates de segurança/recuperação pendentes.  
**Próxima ação:** registrar SHA definitivo da especificação congelada, implementar P0 em branch isolada e executar CI. Não acionar proprietário para tarefas que possam ser executadas com os acessos já disponíveis.
