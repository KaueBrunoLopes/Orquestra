# 12 — Viabilidade Cloudflare, limites e orçamento do piloto

**Verificado em fontes públicas oficiais em 17/11/2026.** Não tivemos acesso à conta da TOORU, seus planos, uso corrente, zonas, faturamento ou elegibilidade de recursos. Valores abaixo são limites publicados, não uma garantia de custo real.

## 1. Limites do plano gratuito relevantes ao TOORU

| Serviço/dimensão | Limite publicado | Consequência para o desenho |
|---|---|---|
| Workers Free / requests | 100.000 por dia | API e possíveis funções consomem cota do plano da conta. |
| Workers Free / CPU | 10 ms por invocação | Provar autenticação/criptografia e rotas de escrita sob limite. |
| Workers Free / subrequests | 50 por invocação | Evitar fluxos que disparem muitas chamadas separadas. |
| D1 Free / bancos | 10 por conta | Homologação e produção usam bancos separados; acompanhar estoque da conta. |
| D1 Free / banco | **500 MB por banco** | Nunca afirmar 10 GB/banco no Free; 10 GB é limite do Paid. |
| D1 Free / armazenamento total | 5 GB por conta | Inclui todos bancos D1 da conta. |
| D1 Free / rows read | 5 milhões por dia | Painel e polling podem atingir cotas se consultas não forem eficientes. |
| D1 Free / rows written | 100 mil por dia | Índices também influenciam linhas contabilizadas. |
| D1 Free / queries por invocação | 50 | Batch pode reduzir round trips; analisar também leituras/escritas reais. |
| D1 Time Travel Free | 7 dias | Recuperação pontual local à janela, com operação destrutiva in-place. |
| Durable Objects Free / requests | 100 mil por dia | Conexão e mensagens podem compor consumo. |
| Durable Objects Free / duração | 13 mil GB-s por dia | Hibernação é importante para custo. |
| Durable Objects Free / backend | SQLite | Seleção obrigatória do backend de armazenamento do namespace. |
| R2 Standard / free tier | 10 GB-mês, 1M gravações Classe A e 10M leituras Classe B por mês | Pode suportar cópias de backup pequenas; verificar habilitação e faturamento. |
| Workflows Free / steps | 3.000 por dia | Alternativa para exportação D1 → R2 com retentativas; cotas adicionais. |
| Workers Logs Free / retenção atual | 3 dias em 17/11/2026 | **Não** substitui auditoria própria de 30 dias. Mudança de preço prevista para 01/12/2026. |

## 2. Consequências para o produto

**A. Autenticação.** O limite de 10 ms por invocação requer benchmark da escolha de KDF/hash no runtime real. Não usar algoritmo/fraco por economia. Se necessário, considerar ajuste da arquitetura ou Workers Paid com orçamento aprovado. Testar login normal, credencial incorreta, MFA e proteção a ataques.

**B. Queries.** D1 é o banco de verdade e pode receber consultas de 3 operadores, clientes e outbox. Painel será atualizado por WebSocket com snapshots de recuperação, sem polling agressivo dos operadores. Cliente pode consultar apenas seus próprios estados em intervalos moderados (proposta) e ao voltar ao foco; medir gastos.

**C. Tempo real.** Um Durable Object hibernável por restaurante via WebSocket Hibernation API. A instância pode dormir sem derrubar os WebSockets se elegível; confirmar que nenhuma operação/temporizador bloqueia hibernação. Usar D1 como estado autoritativo.

**D. Transações.** O `D1Database.batch()` executa statements em uma transação e desfaz o conjunto se algum falhar. Essa capacidade ajuda, mas não encerra riscos de lógica de negócio concorrente sem restrições e testes.

**E. Backup.** A Cloudflare documenta D1 export via API e exemplo com Workflows→R2. **Proposta**: backup diário consistente, criptografado e com retenção de sete dias em R2 Standard (se conta permitir e custos se mantiverem aceitáveis). Nenhum backup foi configurado. Documentar aviso de falha do backup; não assumir que exportação por si só prova restauração.

**F. Restauração.** `Time Travel` restaura o banco de forma destrutiva e cancela operações em andamento; não utilizar em produção como procedimento normal sem plano de incidentes e validação. Rotação/revogação de tokens e estado de mesas são especialmente sensíveis a backup antigo.

**G. Auditoria.** Guardar ações operacionais e de segurança em `audit_logs` no D1 com retenção de 30 dias; logs nativos da plataforma são telemetria de diagnóstico com janela diferente. Evitar tokens/senhas/PIs em ambos.

## 3. Estimativa qualitativa de custos

| Período | Diretriz | Risco de custo |
|---|---|---|
| Design e especificação | Arquivos locais apenas | Nenhum recurso novo contratado |
| Desenvolvimento | Local + GitHub privado existente/novo autorizado futuramente | GitHub Actions e uso de serviços limitados por quotas |
| Homologação | Um conjunto isolado Workers, D1, DO e estáticos | Consome quotas da conta e eventualmente recursos compartilhados |
| Piloto real | 1 restaurante, até 3 dispositivos de equipe, número de clientes a medir | Risco de estouro de limites; mensalidade mínima Workers Paid de US$ 5 caso plano pago seja necessário |
| Cópias de segurança | R2 Standard com retenção 7 dias (proposta) | Medir tamanho/exportação, operações e eventual necessidade de ativação do R2 |

**Não há garantia de R$ 0**; os limites Free são compartilhados e, ao exceder cotas, operações podem falhar em vez de gerar excedente pago.

## 4. Plano de verificação factual [V]

1. Confirmar com o usuário a conta Cloudflare que hospedará o sistema, sem solicitar credenciais/segredos em chat.
2. Consultar planos ativos e consumo atual de Workers, D1, DO, R2, Workflows, Pages e logs na conta real.
3. Validar se há espaço para 2 ambientes remotos sem afetar o site corporativo TOORU.
4. Confirmar disponibilidade de DO SQLite e WebSocket Hibernation; testar reconexão e hibernação.
5. Confirmar funcionamento de Time Travel e exportação de D1 novo; avaliar R2 e Workflows e rotina diária.
6. Benchmark de autenticação segura sob CPU Free; comparar custo do plano Paid sem reduzir segurança.
7. Medir 30 mesas simuladas, até 3 dispositivos operacionais e múltiplos celulares clientes; medir tempo, erros, rows read/write e DO requests/duração.
8. Definir limite de segurança operacional de consumo e um plano de reação antes de esgotar quotas.
9. Reconsultar limites e preços imediatamente antes do deploy, incluindo a mudança anunciada de Workers Logs em dezembro de 2026.

## 5. Referências públicas (Cloudflare oficial)

- Workers Limits: https://developers.cloudflare.com/workers/platform/limits/
- Workers Pricing: https://developers.cloudflare.com/workers/platform/pricing/
- D1 Pricing: https://developers.cloudflare.com/d1/platform/pricing/
- D1 Limits: https://developers.cloudflare.com/d1/platform/limits/
- Durable Objects Pricing: https://developers.cloudflare.com/durable-objects/platform/pricing/
- Hibernatable WebSockets: https://developers.cloudflare.com/durable-objects/best-practices/websockets/
- D1 Time Travel: https://developers.cloudflare.com/d1/reference/time-travel/
- D1 batch and transaction: https://developers.cloudflare.com/d1/observability/find-expensive-queries/
- Export D1 to R2: https://developers.cloudflare.com/workflows/examples/backup-d1/
- Workflows Pricing: https://developers.cloudflare.com/workflows/reference/pricing/
- R2 Pricing: https://developers.cloudflare.com/r2/pricing/

**Nota:** exemplos e documentação pública não comprovam disponibilidade específica na conta da TOORU.


## Atualização v1.2 — avaliação para NFC e expurgo mensal
O acesso NFC usa URL HTTPS padrão e não depende de integração com leitor NFC do servidor ou API Web NFC do navegador. A URL é pública e imutável por tag; os controles de sessão continuam no Worker/D1.
A tarefa de limpeza será por calendário e fuso da unidade. Verificar suporte de Cron Triggers (ou mecanismo de agendamento equivalente), limite por invocação, custo, granulação do horário, retentativas e controle transacional de lotes na conta real. **Este adendo não representa nova verificação online de preço/quota**: os números anteriores do documento são datados de 17/11/2026.
Antes da escolha do domínio final, aprovar URL canônica pública e política de manutenção de domínio/redirecionamento a longo prazo; a tag gravada não deve precisar de reprogramação.
