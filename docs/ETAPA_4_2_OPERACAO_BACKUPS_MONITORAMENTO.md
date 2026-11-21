# ORQUESTRA — Etapa 4.2 | Operação, backups e monitoramento

**Data:** 21/11/2026. **Primeira entrega:** 4.2-A — monitoramento operacional com evidência gravada em D1. **Branch:** `chore/homolog-cloudflare`. **Produção:** `main` preservada.

## 1. Situação auditada antes da entrega

- Worker TypeScript com `scheduled()` e configuração homolog `crons = ["0 * * * *"]`, execução de manutenção a cada hora.
- Cron exclui de forma progressiva chamados encerrados, participantes/eventos associados, auditoria antiga, limitações, idempotência, outbox entregue e sessões inativas sem dependências.
- Eventos são produzidos em `event_outbox`; `drainEvents` tenta encaminhá-los ao Durable Object/WebSocket e registra `delivered_at` ou incrementa `attempts`. O fato de o DO aceitar o broadcast **não significa que todos os celulares receberam**.
- Admin já verifica `SELECT 1` e vínculos D1 sob MFA; antes, **não tinha sinal persistente da última execução do Cron nem resumo de eventos atrasados**.
- Os workflows impedem deploy fora de `chore/homolog-cloudflare`, aplicam migrações aditivas antes do Worker e auditam dependências. Nenhuma rotina automática de export/backup externo foi comprovada no código.

## 2. Entrega 4.2-A — observabilidade básica

Nova migração aditiva `0013_platform_job_health.sql` cria uma linha `hourly_maintenance` com `run_id`, início, término, último sucesso e estado `NOT_OBSERVED`/`RUNNING`/`OK`/`FAILED`. Não armazena dados de clientes, senhas, IDs de mesas/tags ou conteúdo dos erros.

O `scheduled()` registra início, executa a manutenção já existente e registra sucesso/falha. A falha **continua propagada ao Cron Trigger**. Escritas de conclusão usam `WHERE run_id=?` para que uma execução anterior não substitua a versão de uma execução concorrente.

No painel `/admin` > **Início > Verificações da plataforma** (MFA), o endpoint existente adiciona:

| Sinal | Estado aceitável | Atenção |
|---|---|---|
| Cron de manutenção | Último sucesso há até 150 minutos | Execução falhou, conclusão antiga; execução aberta há mais de 20 minutos |
| Eventos de sincronização pendentes | Fila vazia | Evento mais antigo > 10 minutos, 100 ou mais pendentes, ou pelo menos 5 tentativas de entrega |
| Sem informação | “Aguardando Cron”, “Executando” ou “Não verificado” | Não interpretar como funcionamento comprovado |

Consultas SQL retornam **apenas contagem, data e maior número de tentativas**. Nenhum payload, URL NFC, nome de cliente, ID de restaurante ou senha é devolvido. Erros D1 nessa consulta produzem status inconclusivo. O Admin atualiza somente enquanto visível, a cada 5 minutos. Isso **não configura alerta externo, monitoramento 24 horas nem teste end-to-end de WebSocket**.

**Aceite:** CI Node/TypeScript, Python SQLite aplicando todas as migrations, regressão de dois tenants, verificação de migração no deploy e teste visual no Admin. No primeiro deploy, sem execução horária observada, o sinal deve indicar **Aguardando Cron**, nunca verde inventado.

## 3. Recuperação D1 — instruções seguras, SEM EXECUÇÃO

A Cloudflare documenta o **Time Travel** (recuperação para um ponto no tempo) no D1 de armazenamento atual. A janela anunciada é de **7 dias no Workers Free** ou **30 dias no Workers Paid**, conforme o plano aplicável; é necessário verificar o tipo da base e o plano da conta. Isso **não substitui cópia externa com retenção própria**.

Antes de qualquer ação:

1. Confirmar o **ambiente/ID** do banco, plano, permissão Cloudflare, responsáveis e intervalo requerido de recuperação (RPO/RTO). O banco de homologação é `orquestra-homolog-db`; nunca reutilizar seus comandos para `main`/produção.
2. Consultar informações e bookmark Time Travel **somente leitura**, por exemplo:
   `npx wrangler d1 time-travel info orquestra-homolog-db --config services/api/wrangler.homolog.toml`
3. Quando for realmente necessário um arquivo independente, planejar exportação para diretório criptografado **fora** do repositório e do histórico do GitHub, com acesso restrito e política de descarte. A CLI oferece `wrangler d1 export ... --remote --output=...`; esta exportação pode bloquear outras consultas durante sua execução. **Não exportar automaticamente nem publicar dumps em Actions/artifacts**.
4. Exercitar recuperação **apenas em banco isolado descartável e com dados fictícios/sanitizados**; confirmar migrations, FKs, ocupações, tags e rotas. Registrar data, checksum criptográfico do arquivo, aprovação e resultado, sem transcrever dados pessoais.
5. Obter autorização explícita do proprietário e plano de interrupção antes de qualquer restauração **in place**. `time-travel restore` sobrescreve o banco e pode cancelar consultas em andamento. **Não há comando de restore automático incluído neste projeto.**
6. Definir armazenamento externo (ex.: R2), criptografia, acesso mínimo, redundância, periodicidade, testes de restauração e descarte. Conferir custos e contrato antes de habilitar.

**Documentação oficial usada para o procedimento:**
- https://developers.cloudflare.com/d1/reference/time-travel/
- https://developers.cloudflare.com/d1/best-practices/import-export-data/
- https://developers.cloudflare.com/workers/configuration/cron-triggers/

## 3.1. Decisão Free-first — sem ativar serviços pagos

A TOORU decidiu manter os recursos existentes do ORQUESTRA no **Free** por enquanto. A preparação da 4.2-B utiliza apenas um manifesto de política e testes locais; não há serviço externo ativado, dump real ou modificação de faturamento. Os limites de uso são referências e devem ser conferidos na conta Cloudflare.

**Plano de capacidade e migração futura:** `docs/ETAPA_4_2_B_FREE_FIRST_UPGRADE.md`. **Regra automatizada:** `ops/free-first-policy.json` validada por `scripts/check_free_first.mjs`. **Ensaio de backup/restore:** `scripts/free_first_restore_drill.py`, executado em arquivos SQLite temporários e fictícios, sem acesso remoto. Isso não demonstra a recuperabilidade real do D1.

## 3.2. Alertas operacionais Free-first — 4.2-C

Na homologação, o Admin TOORU passa a destacar incidentes de API/D1, divergências entre restaurantes, falhas e atrasos do Cron e eventos acumulados. O navegador pode apresentar notificações **somente após a permissão explícita**, quando o painel estiver aberto e visível. Não há monitor externo 24h, mensagem por e-mail, WhatsApp nem contratação de serviço. O endpoint de saúde HTTP existente não substitui o diagnóstico de D1/DO.

**Especificação, limitações e plano de evolução:** docs/ETAPA_4_2_C_ALERTAS_FREE.md.

## 4. Incidentes e monitoramento — protocolo inicial

| Sintoma observado | Prioridade | Ação segura |
|---|---|---|
| Cron falhou ou não concluiu há > 150 min | P1 | Consultar **Cron Events** no painel Cloudflare, conferir logs de erro sem copiar dados pessoais, migrations/D1, liberar apenas após identificar causa |
| Evento parado > 10 min, >= 100 pendentes ou >= 5 tentativas | P1 | Conferir D1, DO e Workers/WS; preservar a outbox não entregue; não executar DELETE ou UPDATE manual de status |
| Falha de D1 no Admin | P0 (se persistente) | Não interpretar dashboard como íntegro; testar health/credenciais/rede; desabilitar implantação enquanto não resolvido |
| Divergência em vínculo de tenants | P0 | Suspender novas implantações e investigar causa e escopo, sem apagar registros; aplicar correção com testes |
| Suspeita de perda de dados | P0 | Congelar ações destrutivas, preservar evidências, acionar responsáveis, revisar último bookmark/export; restauração exige aceite |

**Manuais úteis:** Cloudflare > Workers & Pages > `orquestra-homolog` > Settings > Trigger Events > View events. O histórico de Cron Events cobre as 100 invocações mais recentes na interface. Logs e métricas adicionais dependem de configuração/limites de observabilidade da conta.

**Privacidade e custos:** não ativar coleta extensa de logs, coleta de payloads ou exportações de dados sem inventário LGPD e avaliação de custos. Backup e observabilidade devem obedecer aos acessos mínimos por papel, segregação entre ambientes e políticas de retenção aprovadas.

## 5. Sequência planejada — etapa 4.2

| Subetapa | Entrega | Gate |
|---|---|---|
| **4.2-A** | Batimento Cron, visibilidade de outbox, indicadores MFA, testes de migração e runbook de backup | CI verde, deploy homolog, primeiro Cron observado |
| **4.2-B — Free-first** | Perfil Free declarativo, bloqueios para serviços pagos, ensaio de restore SQLite sintético, documentação de upgrade | **Preparação técnica** aprovada após CI; backup externo real, restauração D1 e política de retenção permanecem pendentes de autorização |
| **4.2-C — Free-first** | Alertas internos prioritários e notificações opt-in do navegador, 5 min enquanto Admin aberto | **Automação interna implementada**; monitor externo 24h, canal de entrega fora da sessão e SLA ainda pendentes |
| **4.2-D** | Teste de carga controlado, degradação, plano de rollback, incidentes e critérios de lançamento | Sem dados reais e sem gerar tráfego de carga desnecessário em clientes |

### 4.2-D — carga e painel de capacidade (implementação em branch, aguardando gates)

- Indicadores Free de **Workers requests/dia, D1 rows read e rows written** para a
  **conta Cloudflare inteira**, sob MFA. Sem token Analytics:Read configurado,
  exibem "Sem leitura"; referências 70%/85%, sem afirmar consumo fictício.
- O painel não mostra ainda uso DO, armazenamento, CPU nem cobrança confirmada.
- CI e pré-deploy executam simulação SQLite descartável de concorrência,
  reconexão, isolamento e rollback transacional, sem tráfego Cloudflare.
- O procedimento de rollback de Worker está documentado, **não automatizado**.
- Permanecem pendentes carga HTTP/WS remota, validação de indicadores reais,
  recuperação D1 em banco isolado e aprovações de segurança/comercial.
- Detalhes: `docs/ETAPA_4_2_D_CARGA_CAPACIDADE_ROLLBACK.md`.

**Pendências P0 anteriores continuam:** 4.1-B (testes autenticados de acessos cruzados e WS remoto não executados integralmente), 4.1-C (Cloudflare Access/WAF/secrets), 4.1-D (revisão jurídica de bases legais, contratos, backups e direitos). Esta entrega não afirma sistema pronto para venda/produção.
