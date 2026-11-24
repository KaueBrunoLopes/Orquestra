# Vértice — Proposta comercial preliminar e modelo de custos (sem aprovação de preços)

**Data do estudo:** 24/11/2026. **Status:** proposta para validação; não é tabela pública aprovada, promessa de funcionalidades nem autorização de venda/deploy. Rodadas 1–4 vinculadas a `docs/VERTICE_OPERACAO_INTEGRADA_REQUISITOS.md`.

## 1. Escopo comercial aprovado versus preços propostos

**Aprovado pelo proprietário:** três pacotes progressivos com módulos opcionais; mensalidade por unidade e faixas de mesas; instalação e equipamentos em cobrança separada; restaurante administra a operação, TOORU administra implantação/integrações/recursos contratados. Impressão automática não entra na primeira entrega; cozinha usa obrigatoriamente painel digital KDS.

**Propostos e NÃO aprovados:** nomes, preços, franquias de mesas/estações, limites de suporte, custos/hora, taxa tributária de referência e adicionais abaixo. Simulação não cria cobranças nem habilita recursos.

## 2. Proposta inicial para restaurantes de até 20 mesas

| Plano | Mensalidade proposta | Implantação proposta (uma vez) | Inclui |
| --- | ---: | ---: | --- |
| **Vértice Atendimento** | **R$ 149** | **R$ 590** | Módulo já existente: NFC, chamar garçom/conta, solicitações rápidas, central de mesas, informações ao cliente, avaliações e identificação opcional, respeitando LGPD |
| **Vértice Operação** | **R$ 299** | **R$ 1.290** | Atendimento + cardápio interno básico, pedidos pelo garçom e opcionalmente NFC, cadeiras numeradas automáticas, rodadas de pedidos, painel digital da cozinha (KDS), marcos de preparo/entrega, impressão manual e valor de consumo por mesa |
| **Vértice Gestão** | **R$ 499** | **R$ 2.590** | Operação + múltiplos setores de cozinha, perfis e permissões individuais ajustáveis, conta por cadeira, divisão, descontos, pagamentos externos parciais, transferências autorizadas, políticas financeiras e trilha de auditoria |

**Regras transversais:** segurança, isolamento, PIN individual, rastreabilidade, funcionamento digital da cozinha e preservação de funcionalidades básicas NÃO devem virar recurso pago separado onde forem necessários para operar com segurança. A composição exata por plano e limites de funcionários/estações depende de última aprovação técnica e comercial.

**Não incluídos:** PDV fiscal, NF-e/NFC-e, TEF, Pix/cartão processado dentro do Vértice, estoque, ficha técnica, delivery, integrações com PDV, processamento de vendas em marketplaces, serviços pagos de SMS/WhatsApp, impressão automática na primeira versão. Equipamentos físicos e logística cobrados à parte.

**Faixas propostas de mesas por unidade:** 1–20 valor-base; 21–40 acréscimo de R$ 79/mês; 41–60 acréscimo de R$ 158/mês; mais de 60 mesas e redes multiunidade sob proposta. Esses números são hipótese comercial, não limites técnicos comprovados.

**Complementos futuros/à aprovação:** estação digital extra de cozinha +R$ 49/mês; cadastro e migração assistida de cardápio além da implantação por R$ 140/h; treinamento adicional R$ 140/h; impressão automática somente quando homologada, com preço próprio e instalação de agente/equipamento. Não vender módulos ainda não construídos.

## 3. Custo unitário mensal modelado por cliente (não é fatura da Cloudflare)

### Premissas internas hipotéticas — validar com a TOORU

- Custo de mão de obra técnica/suporte **R$ 70 por hora** (valor de referência para planejamento, NÃO remuneração real informada).
- Atendimento: **0,5 h/mês**; Operação: **1,0 h/mês**; Gestão: **1,5 h/mês** em média.
- Reserva proporcional de infraestrutura, backup, monitoramento e armazenamento: **R$ 15 / R$ 25 / R$ 40 por cliente/mês**. São centros de custos rateados, não preços de fornecedor por restaurante.
- Administração, faturamento e sucesso do cliente: **R$ 10 / R$ 20 / R$ 30 por cliente/mês**.
- **Provisão tributária ilustrativa de 10% da receita** para análise de sensibilidade. A alíquota e o enquadramento efetivos dependem de CNPJ/CNAE/regime e revisão contábil.
- Não foram incluídos marketing/CAC, comissões, inadimplência, custo histórico de desenvolvimento, remuneração dos sócios, impostos sobre folha, despesas gerais fixas e despesas bancárias. A "contribuição" abaixo NÃO é lucro líquido nem EBITDA.

| Plano | Receita | Horas de suporte × R$70 | Infra/backup | Administrativo | Provisão fiscal 10% | Total modelado | Contribuição* | % receita |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Atendimento | R$ 149,00 | R$ 35,00 | R$ 15,00 | R$ 10,00 | R$ 14,90 | **R$ 74,90** | **R$ 74,10** | **49,7%** |
| Operação | R$ 299,00 | R$ 70,00 | R$ 25,00 | R$ 20,00 | R$ 29,90 | **R$ 144,90** | **R$ 154,10** | **51,5%** |
| Gestão | R$ 499,00 | R$ 105,00 | R$ 40,00 | R$ 30,00 | R$ 49,90 | **R$ 224,90** | **R$ 274,10** | **54,9%** |

*Contribuição antes dos custos fixos, aquisição do cliente e demais despesas não modeladas. Um único atendimento extraordinário de 3 horas consome **R$ 210** da margem, mostrando por que SLA e implantação precisam ser bem contratados.

### Implantação — simulação de horas, deslocamento e custo direto

| Plano | Horas modeladas | Horas × R$70 | Reserva logística e insumos | Custo modelado | Taxa sugerida | Saldo antes de outros encargos |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Atendimento | 3 h | R$ 210 | R$ 80 | R$ 290 | R$ 590 | R$ 300 |
| Operação | 9 h | R$ 630 | R$ 180 | R$ 810 | R$ 1.290 | R$ 480 |
| Gestão | 18 h | R$ 1.260 | R$ 350 | R$ 1.610 | R$ 2.590 | R$ 980 |

Essas margens de implantação não descontam impostos, aquisição, custos de viagem fora da cidade ou equipamentos. Implantação inclui configuração inicial, importação/cadastro básico pactuado e treinamento conforme limite contratual; o que exceder deve ter orçamento claro.

## 4. Infraestrutura — tarifas públicas de referência e cuidado com o Free

**Cloudflare Workers (fontes oficiais consultadas em 24/11/2026):** Free até **100.000 requisições/dia por conta** e CPU restrita; Workers Paid tem base de aproximadamente **US$ 5/mês por conta**, com milhões de requisições incluídas, sujeitas às regras e medições reais de CPU, D1 e Durable Objects. Não converter US$ para R$ sem cotação e tributos da fatura. Não multiplicar a mensalidade-base por cada restaurante: é uma cota compartilhada da conta.

**Cloudflare D1:** Free até **5 milhões de linhas lidas/dia**, **100 mil escritas/dia** e **5 GB de armazenamento total**. No Paid, há franquias mensais maiores e custo incremental. Durable Objects têm quotas separadas; WebSocket e hibernação impactam o custo. Limite ultrapassado no Free pode interromper serviço, portanto não oferecer SLA comercial baseado somente no Free.

**Reserva mensal de infraestrutura** nos custos unitários é uma **hipótese de planejamento** para amortizar serviços compartilhados (Cloudflare, monitoramento, backups externos, imagens de produtos, logs). Custo real por cliente deverá ser medido por conta/uso e comparado com a reserva.

**Cenário meramente ilustrativo, não aferição real:** restaurante de 20 mesas, duas ocupações por dia, 26 dias/mês, 25 requisições de API por ocupação e três terminais operando 8 h/dia com uma reconsulta por minuto:
- Tráfego por ocupação: 20 × 2 × 25 = **1.000 requests/dia**;
- Terminais: 3 × 8 × 60 = **1.440 requests/dia**;
- Total simulado: **2.440 requests/dia por restaurante**, ou **63.440/mês em 26 dias**;
- 20 restaurantes dessa classe: aproximadamente **48.800 requests/dia**; 40: **97.600 requests/dia**, antes de outros Workers, tráfego administrativo, reenvios e picos. Não utilizar esta simulação como limiar real para upgrade: a arquitetura com WebSockets e intervalos diferentes altera o consumo.

**Política:** manter Free-first durante desenvolvimento, sem upgrade automático; **avaliar contratar Workers Paid antes de vender**, por causa da interrupção no estouro do Free, somente após aprovação de custo pela TOORU. Inspecionar também GitHub Actions, proteção de branch, armazenamento R2 de fotos e backup seguro, além das cotas de D1/DO.

Fontes oficiais:
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/d1/platform/pricing/
- https://github.com/pricing

## 5. Preços concorrentes públicos (referência de mercado, não comparação funcional equivalente)

Consultas em 24/11/2026, valores divulgados nas próprias páginas, sujeitos a mudanças/contratos:
- APRO Gestão anuncia **R$ 99,90/mês** para pacote com gestão, cardápio e aspectos fiscais: https://aprogestao.com.br/
- Sai Pedido anuncia plano **Salão por R$ 169,90/mês** (mensal) e "Completo" por **R$ 269,90/mês** (mensal), com recursos extras que não estão no escopo atual do Vértice: https://saipedido.com.br/
- Saipos anuncia planos **a partir de R$ 240,79/mês**: https://saipos.com/planos-e-precos
- StarChef anuncia Essencial **a partir de R$ 549/mês**: https://starchef.com.br/

**Conclusão comercial:** o Vértice Operação a R$299 e Gestão a R$499 ficam acima de alternativas com PDV, fiscal ou impressão automática. Não vender como "sistema completo" no sentido PDV/fiscal. Justificar preço por atendimento NFC, experiência do cliente, distribuição por cadeira, cozinha digital e implantação/treinamento assistidos. Testar disposição a pagar antes de publicar uma tabela definitiva. O pacote Atendimento a R$149 enfrenta alternativas com mais recursos, mas pode servir a operações que querem apenas organização do salão.

## 6. Próximos números que faltam medir para aprovar preços

1. **Taxa real de suporte por restaurante** (0,5/1/1,5 horas são placeholders), salário ou custo-hora interno, política de atendimento emergencial e custos de deslocamento.
2. **Tempo real de implantação** e quantos produtos, funcionários, mesas, setores e dispositivos serão configurados dentro da taxa.
3. **Carga real** de pedidos/ocupação, web sockets, polling, D1 reads/writes, armazenamento de fotos e logs, picos e capacidade; simulações não provam comportamento em produção.
4. **Taxa tributária e tipo de nota** com a contabilidade; não assumir que 10% representa regime da TOORU.
5. **Suporte por plano**: horário, canais, SLA, urgência, visita presencial, treinamento e custos fora de escopo.
6. **Vendas**: conversão comercial, custo de aquisição, churn, inadimplência, margem por pacote, desconto anual e comissão.
7. **Hardware**: fornecedores e lista homologada, preço de aquisição, estoque, margem na revenda, garantia, logística e quem responde pela instalação.

**Decisão recomendada:** manter a tabela apenas como referência interna. Aprovar preços somente após fechar a Rodada 5, homologar o produto e testar consumo/tempo de implantação com dados fictícios. `main` e produção continuam inalteradas.
