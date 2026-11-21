# ORQUESTRA — 4.2-B | Operação Free-first e prontidão para planos pagos

**Decisão do proprietário:** manter **todos os componentes existentes na modalidade gratuita**, sem habilitar serviços extras ou cobrança nesta fase. Preparar migração futura **sem realizá-la**. **Ambiente de implementação:** \`chore/homolog-cloudflare\`; \`main\` e a produção não serão alterados.

**Situação atual:** \`ops/free-first-policy.json\` é a intenção de produto/código, **não consulta nem prova o plano efetivo ou a conta de faturamento Cloudflare**. Conferir o plano e uso real nos dashboards Cloudflare/GitHub antes de afirmar custo zero.

## 1. Matriz de uso: agora x futuro

| Componente | Agora (Free-first) | Se a TOORU autorizar plano pago |
|---|---|---|
| Cloudflare Workers | Worker de homologação existente, sem novas rotas premium | Reavaliar CPU, requisições, limites, SLA e custo de execução |
| D1/SQLite | Banco atual único na configuração de homologação, preservando histórico e URLs NFC | Aumentar limites disponíveis sem mover dados por padrão; avaliar sharding só por necessidade de capacidade |
| Durable Objects/WebSocket | SQLite-backed DO atual, compatível com Workers Free | Avaliar mais instâncias/consumo somente se indicadores mostrarem necessidade |
| Cron | Mesmo agendamento de manutenção existente, **uma vez por hora** | Considerar separar tarefas/ciclos somente após medir CPU e consumo |
| Recuperação | Time Travel nativo do D1: janela Free de até **7 dias** | Janela do Workers Paid: até **30 dias**, sujeita ao produto e condições de conta |
| Backup externo | **Não configurado nem executado.** Nenhuma credencial externa, R2 ou exportação automática | Projeto futuro de cópias criptografadas, armazenamento, retenção, testes e incidentes — após aprovação técnica/jurídica/financeira |
| Monitoramento | Indicadores MFA já existentes de Cron/outbox/estado do D1 no Admin, sem notificações automáticas | Avaliar monitoramento externo, alertas e custos por volume/log |
| CI GitHub | Testes existentes; cancelamento de execuções antigas no mesmo ref do CI reduz desperdício | Ajustar orçamento de GitHub Actions e revisões/proteções de branch se aprovado |

**Nenhum recurso pago, serviço de backup, armazenamento ou automação adicional está ligado por esta entrega.**

## 2. Limites oficiais de referência (consultados em 21/11/2026)

| Recurso | Free | Trabalharemos assim |
|---|---|---|
| Workers | 100 mil requisições/dia | Acompanhar tráfego real da conta; nenhuma promessa de escalabilidade garantida |
| Workers CPU | 10 ms de CPU por invocação HTTP e por Cron | Observar "Exceeded CPU Time Limits"; latência de rede não equivale a CPU |
| Cron Triggers | Até 5 por conta | Manter 1 Cron no Worker de homologação |
| D1: banco individual | 500 MB | Não criar outro banco sem necessidade; observar ocupação real |
| D1: limite total da conta | 5 GB | Observar todos os bancos da conta, não apenas o ORQUESTRA |
| D1: leituras | 5 milhões de linhas por dia | Monitorar _rows read_ por varredura (não apenas resultado SQL retornado) |
| D1: gravações | 100 mil linhas por dia | Monitorar _rows written_ incluindo efeitos de índices |
| D1: bancos | 10 por conta | Preservar banco de homologação; plano de testes usa arquivos temporários locais |
| D1: consultas por Worker | 50 por invocação | Não ampliar consultas por chamada sem revisar desempenho |
| D1 Time Travel | 7 dias | Não presumir retenção externa nem restauração para datas mais antigas |

**Importante:** em Free, exceder cotas D1 de leitura/gravação pode gerar erros até a renovação diária. O uso futuro de Paid pode gerar cobrança variável. Os números são referências publicadas pelo provedor e poderão mudar.

Fontes oficiais:
- D1 limits: https://developers.cloudflare.com/d1/platform/limits/
- D1 pricing: https://developers.cloudflare.com/d1/platform/pricing/
- Workers limits: https://developers.cloudflare.com/workers/platform/limits/
- D1 Time Travel: https://developers.cloudflare.com/d1/reference/time-travel/
- D1 export: https://developers.cloudflare.com/d1/best-practices/import-export-data/
- GitHub Actions: https://docs.github.com/en/actions/concepts/billing-and-usage

## 3. Alertas internos de capacidade (planejamento, **não** monitoramento automático)

**70% de qualquer cota:** revisar métricas e custo operacional, otimizar índices/consultas e registrar tendência.

**85%:** analisar capacidade prevista, impacto em clientes, risco de indisponibilidade e proposta financeira de upgrade; **não contratar nem habilitar automaticamente**.

**100% ou limite de CPU:** possível erro, indisponibilidade ou interrupção de operações. Priorizar estabilização e diagnóstico da Cloudflare; exigir aprovação antes de novo recurso.

Limiares registrados no arquivo \`ops/free-first-policy.json\` são **recomendações operacionais**. Este commit **não implementa alertas de faturamento**, não consulta uso da conta e não garante impedir cobranças já autorizadas pela conta. Verificar periodicamente métricas D1, Workers, Durable Objects e o faturamento real.

## 4. Backups no Free — o que existe e o que falta

O mecanismo D1 Time Travel é oferecido pela Cloudflare para bases elegíveis; a janela Free é de até 7 dias. Isso **não é um arquivo de backup criptografado independente**. A política da TOORU deve separar:

- **Recuperação nativa:** Time Travel quando disponível e dentro da janela. \`restore\` real sobrescreve o banco. Nunca executar em banco ativo sem autorização, plano de parada e evidências.
- **Backup externo:** **pendente**. Não há agendamento, exportação, chaves, storage, cópia periódica nem teste de recuperação de D1 remoto nesta etapa.
- **Teste local:** \`scripts/free_first_restore_drill.py\` executa migrations e dados totalmente sintéticos em SQLite temporário, cria uma cópia local e restaura para **outro** arquivo temporário, conferindo integridade e segregação A/B. Não se conecta à Cloudflare. **Não comprova restore D1 remoto**.
- **Proteção do repositório:** dumps e arquivos de backup são ignorados; nunca incluir exports/credenciais em PRs, logs, evidências ou artefatos GitHub.

Se for aprovado backup manual externo mesmo no Free no futuro, combinar antes: responsável, periodicidade, destino privado criptografado, prazos LGPD, janela de manutenção (export D1 pode bloquear requisições), capacidade e plano de retenção. **Não executar isso como parte do CI**.

## 5. Controles preventivos implantados

- \`ops/free-first-policy.json\`: plano desejado \`free\`, cotas de referência, recursos extras desligados, upgrade não autorizado.
- \`scripts/check_free_first.mjs\`: valida somente arquivos do repositório, rejeita configuração paga/serviços adicionais e rotinas de export/restore em workflows; **não acessa Cloudflare, não lê secrets e não é garantia de faturamento**.
- \`scripts/check_free_first.test.mjs\`: testes negativos que falham diante de alterações acidentais de plano, configuração e pipeline.
- \`scripts/free_first_restore_drill.py\`: restauração **apenas local** com dados fictícios e todas as migrações.
- \`.gitignore\`: exclusão preventiva dos caminhos de dumps e backups.
- \`.github/workflows/ci.yml\`: CI mantém cobertura; novas execuções de CI do **mesmo ref** cancelam as obsoletas para poupar minutos em repositório privado; deploy permanece com concurrency própria, **sem cancelamento**.
- \`.github/workflows/deploy-homolog.yml\`: valida a política e o teste local antes de publicar; as únicas operações D1 remotas existentes continuam sendo as **migrações aditivas já aprovadas**, sem backups ou restaurações.

## 6. Checklist para eventual migração ao Workers Paid

**Nenhuma etapa abaixo foi autorizada ou executada.**

1. Confirmar quantidade de restaurantes, taxas de chamadas, volume de armazenamento, CPU, chamadas WebSocket e erros; registrar 30 dias de métricas, quando houver dados.
2. Estimar custo mensal e teto financeiro, incluindo Workers, D1, Durable Objects, R2 se realmente necessário, GitHub Actions, logs e possíveis excedentes. Verificar tabela vigente.
3. Definir RPO, RTO, disponibilidade esperada, retenção backup, destino criptografado, rotatividade de chaves e teste de recuperação. Formalizar política LGPD e contratos.
4. Receber aprovação **explícita** do proprietário sobre serviços e custos.
5. Criar PR específico para mudar \`ops/free-first-policy.json\` e os gates, com testes e revisão de segurança; nunca alterar branches/bancos de produção como efeito automático.
6. Configurar somente integrações aprovadas e segregadas por ambiente, com secrets exclusivamente em Cloudflare/GitHub Secrets, acesso mínimo e plano de rollback.
7. Comprovar em homologação, medir por período definido e só depois solicitar autorização expressa para produção. **Não mudar URLs permanentes das tags NFC nem misturar bancos de homologação e produção**.

A migração de plano **não implica** automaticamente nova infraestrutura, novo banco ou migração de dados; decidir pelo uso medido.

## 7. Riscos pendentes antes de lançamento comercial

- Conferir assinatura efetiva Free, uso e limites no painel Cloudflare — ainda não medidos aqui.
- Revisar continuidade no **Cron sob CPU Free** e carga real de banco/Worker; CPU por execução não foi auditada remotamente.
- Exercitar recuperação D1 real em **ambiente isolado, sem dados reais**, com autorização, antes de atribuir RTO/RPO.
- Decidir se um produto comercial com clientes deve ter backup externo independente, incidentes e notificação; não pressupor que Time Travel sozinho seja política suficiente.
- Concluir pendências anteriores 4.1-B (teste HTTP/WS remoto de ataques cruzados), 4.1-C (config Cloudflare Access/WAF/secrets), 4.1-D (jurídico/LGPD), 4.2-C (alertas reais) e 4.2-D (carga/rollback).
