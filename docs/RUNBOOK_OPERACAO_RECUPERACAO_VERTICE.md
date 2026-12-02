# PADRÃO VIGENTE — Backup Vértice alinhado ao Revendas (02/12/2026)

O workflow autorizado PR #105 utiliza a implementação `scripts/backup-crypto.ts` do Revendas (SHA de blob 96eeaacf03df6a1c62436212de206b237398128a) e `scripts/restore-check.ts` adaptado do Revendas (blob 7f616dac01c990e19972dde57bb24967be294c88). TOORUBK1, AES-256-GCM, scrypt N=32768 r=8 p=1, sal/IV aleatórios, manifesto SHA-256/contagens, frase mínima de 20 caracteres. O mesmo fluxo usa Wrangler D1 local descartável, sem conexão remota na restauração; verifica contagens, FK, migrações exatas e conferência adicional SQLite de objetos/colunas e integridade. Export real ainda depende de autorização do proprietário, exclusivamente homolog. Não confundir com script GPG antigo, mantido somente para compatibilidade histórica e descontinuado neste fluxo. Não é necessário instalar GPG/Kleopatra.

Mantidos os nomes já cadastrados dos secrets do Vértice: VERTICE_HOMOLOG_BACKUP_API_TOKEN, VERTICE_HOMOLOG_BACKUP_PASSPHRASE e CLOUDFLARE_ACCOUNT_ID. Não reutilizar frase ou token do Revendas. Não reduzir a entropia de uma frase forte existente. Não compartilhar segredos no chat. Se a frase estiver ausente ou tiver menos de 20 caracteres, corrigir apenas esse secret no repositório do Vértice. Para disparar a revisão NOVA do PR #105, o proprietário retira e reaplica a etiqueta vertice-backup-homolog; reexecutar um run antigo usa código antigo.

Artefato privado de 90 dias: d1.enc, d1.enc.manifest.json, d1.enc.sha256, restore-report.json. Baixar cópia independente e guardar a frase separadamente. Gate de deploy permanece bloqueado sem run real bem-sucedido, restauração, hash, origem e SHA autorizado. Sem migração, deploy ou restauração remota neste PR.

## Evidência histórica verificada e compatibilidade transitória (02/12/2026)

Run real 46925531425 attempt 2, artefato 15632111370, revisão 47015e2df2c2546718359b37366e9d6ba13ee92e: arquivo ZIP baixado e conferido com CRC e SHA-256 do log de upload. Relatório interno comprova restauração SQLite isolada do D1 homolog, prefixo de 15 migrações, integridade OK e zero FK. SHA-256 do conteúdo cifrado 2f610a90b430ba5bf79ebaef1bf0732700f2dfbf6958697d5c98a01d855656d0. A restauração original ocorreu no runner, não foi repetida com passphrase nesta sessão. O gate aceita somente essa evidência histórica pinada, mantendo proprietário, repositório, workflow, SHA, attempt, hash, tamanho, banco, integridade e prazo de 24h. Válida até 03/12/2026 16:29:52Z. Não autoriza automaticamente migração/deploy, exige VERTICE_HOMOLOG_BACKUP_RUN_ID e VERTICE_HOMOLOG_APPROVED_DEPLOY_SHA exato. Após expiração, exigir novo backup real TOORUBK1; não estender prazo nem reaplicar etiqueta sem diagnóstico. Novos backups seguem exclusivamente o padrão Revendas. Autorização da revisão #105 de 02/12 às 17:15:03Z já confirmada; novo run real não identificado. Não repetir configuração de secrets.

## Runbook anterior (histórico; formato GPG substituído para novas execuções)

# VÉRTICE / ORQUESTRA — Runbook de estabilidade e recuperação pré-lançamento

**Revisão:** 21/11/2026. **Dono:** TOORU Soluções Empresariais.
**Escopo automatizado:** repositório `KaueBrunoLopes/Orquestra`, branch
`chore/homolog-cloudflare`. **Nunca** alterar `main` ou publicar cliente real
por um teste. **Plano Cloudflare Free-first**.

## Objetivo e responsabilidade

Encerrar a parte **reprodutível e segura** das etapas (1) testes operacionais
e (2) contingência. O CI executa uma bateria única:

`node scripts/finish_42d.mjs --ci`

Este comando é integrado aos workflows de CI e pré-deploy de homologação,
**não exige digitação do responsável**. Ele:
- Compila e executa o roteador HTTP real do Worker com cookies/sessões
  sintéticas e 2 tenants × 2 operadores, incluindo autorização, MFA
  Admin, revogação, handshake WS e origem inválida.
- Reexecuta a função original de reconexão React com rede sintética, o
  Durable Object real em memória, tratamento de outbox e retransmissão.
- Exercita 8 restaurantes, 48 mesas e múltiplas ondas via SQL SQLite local.
- Verifica snapshot WAL, transação interrompida, SHA-256 de checkpoint,
  restauração em arquivo independente, imutabilidade de NFC, idempotência
  de eventos e ausência de vazamento entre tenants.
- Executa queries de uma versão anterior do Worker sobre o schema atual;
  nunca faz migrations `down`, SQL remoto ou rollback.
- Empacota o **Worker de homologação atual** com `wrangler deploy --dry-run`
  em diretório temporário. **Dry-run não publica código e não valida o
  rollback remoto de uma versão anterior.**

### Critérios que NÃO são substituídos por mocks

| Verificação | Estado | Justificativa |
|---|---|---|
| D1 Time Travel `info` real | Consulta read-only já aprovada | Confirma bookmark; não RPO/RTO ou restore |
| HTTP/WS remotos com cookies válidos de usuários fictícios | **Não executado automaticamente** | CI não possui sessões de operadores e não cria contas no banco ativo |
| Revogação/remobilização remota de duas sessões | **Não executado automaticamente** | Exigiria sessões e banco de homologação sob controle de teste |
| Latência p95 fim-a-fim/CPU/DO Cloudflare | **Não aferidos por esta suíte** | Os tempos de Node/SQLite não são medida real de SLA |
| `d1 time-travel restore` remoto | **Proibido na base ativa** | Cloudflare sobrescreve o D1 no lugar |
| Restore D1 para banco separado | **Não implementado sem aprovação de recurso** | Requer base independente, migrações e política de descarte/autorização |
| `wrangler rollback` remoto | **Não executado** | Poderia interromper sessões/clientes de homologação |
| Access/WAF | Deferidos pelo responsável | **Não devem ser marcados como aprovados**, controles internos de auth mantidos |

**NUNCA** transformar um `PASS` local em `passed_remote`. Sem evidência,
o status é `not_verified`, não `passed`.

## Procedimento de incidente SEV-1 (queda geral, dados divergentes ou isolamento)

1. **Congelar mudanças e escrita de teste.** Não abrir mais sessões,
   não alterar esquema, não mudar plano, não desativar rate limits.
2. Identificar local, horário UTC, versão Worker e sintomas **sem expor**
   IDs de cliente, URL NFC, nome de restaurante, cookies, tokens ou logs
   com dados pessoais.
3. Diferenciar: **erro de interface**, **falha de WebSocket** com HTTP OK,
   **D1 indisponível**, **event_outbox acumulando**, **falha de Origin/auth**
   e **vazamento entre tenants**. Vazamento é SEV-1 obrigatório.
4. Usar o sistema de diagnóstico no Admin com MFA; verificar API, D1, Cron,
   outbox, consumo e diagnósticos. Se o diagnóstico estiver inacessível,
   isso NÃO indica saúde.
5. Em falha WS: confirmar status da sessão, heartbeat, versão do evento e
   reconsulta de snapshot. Preferir reconexão/revalidação antes de mexer
   em dados; nunca reenviar requisições de cliente sem chave idempotente.
6. Em suspeita de perda/corrupção D1: suspender operações mutantes,
   verificar `d1 time-travel info` em modo read-only, preservar
   referências do incidente em cofre apropriado. **Não restaurar
   banco ativo, nem copiar dados pessoais para CI.**
7. Se há candidato a rollback Worker: conferir histórico de deploys,
   compatibilidade do schema atual, bindings e contratos, executar
   `wrangler deploy --dry-run` local, tests e preparar procedimento
   de publicação supervisionada. **Nunca executar automaticamente
   `versions deploy`/`rollback` em produção.**
8. Com autorização operacional separada, executar recuperação em
   ambiente independente; validar integridade, FK, duas organizações,
   pedidos pendentes, tags e sessões antes de considerar troca de tráfego.
9. Reabrir atendimento apenas quando isolamento, autenticação, fila e
   saúde operacional estiverem comprovados; elaborar post-mortem.
10. **Escalonamento:** responsável técnico TOORU decide ação,
    jurídico/privacidade acompanha incidente de dados, responsável
    comercial comunica clientes afetados após validação dos fatos.

## Matriz de restauração / rollback

| Situação | Medida reversível | Restrição |
|---|---|---|
| WebSocket caiu e HTTP ok | Novo socket + snapshot D1 | Nunca duplicar chamados |
| Outbox pendente | Investigar Cron e filas; preservar eventos | Não excluir outbox manualmente |
| Worker novo com erro e D1 íntegro | Preparar versão anterior compatível e dry-run | Rollback remoto requer janela/autorização |
| D1 com estado incorreto | Inspecionar Time Travel / snapshot | Restore in-place destrutivo; proibido no teste |
| Operador invadido/sessão revogada | Revogar sessão via endpoint já existente | Rejeitar novos eventos daquele operador |
| Suspeita de vazamento entre tenants | Congelar e investigar isolamento | Não seguir para publicação ou piloto |

## Controles operacionais já existentes

- **Isolamento:** tenant é definido pelo cookie autenticado; o Worker
  consulta D1 e o Hub revalida sessões revogadas a cada broadcast.
- **Persistência:** D1 como fonte da verdade; outbox e contador de versões;
  após reconexão o frontend executa refresh do painel.
- **Cron:** limpeza incremental/heartbeat, sem supor sucesso em status
  `unknown`. Alertas Admin não são monitor 24×7 com navegador fechado.
- **Free-first:** limite de atenção 70% e análise de upgrade 85% da
  cota pertinente. Não contratar automaticamente.
- **Físico/LGPD:** aprovados por declaração do responsável, com escopo
  explícito no manifesto de lançamento.
- **Segurança Cloudflare Access/WAF:** usuário optou por adiar a auditoria;
  isso **não equivale** a inexistência de risco ou aprovação de configuração.

## Evidências e passagem para o pacote comercial

- GitHub Actions registra resultado de `finish_42d.mjs` em **Step Summary**:
  somente nomes de testes e PASS/FAIL, sem tokens.
- O projeto mantém relatório `docs/ETAPA_4_2_D_RELATORIO_CONSOLIDADO.md`
  e gate `ops/launch-evidence42d.json`.
- Só declarar **Etapas 1 e 2 concluídas em simulação local** se
  `finish_42d.mjs`, CI e deploy protegido passarem.
- **Não declarar recuperação remota validada** sem operação remota segura
  específica e evidências de RPO/RTO.
- **Próximo assunto com responsável:** pacote comercial — preço de
  implantação, placas NFC, mensalidade, SLA de suporte, onboarding,
  contrato e processo de faturamento. Planejamento comercial pode ser
  concluído antes de go-live, sem contornar gates técnicos pendentes.

## Fontes do repositório e referência

- `services/api/src/index.ts`, `services/api/src/hub.ts`
- `apps/web/src/restaurante/Restaurante.tsx`
- `scripts/controlled_load42d.py`
- `scripts/crisis_recovery42d.py`
- `scripts/rollback_compat42d.py`
- `docs/ETAPA_4_2_D_R03_R04_D1_ROLLBACK.md`
- https://developers.cloudflare.com/d1/reference/time-travel/
- https://developers.cloudflare.com/workers/wrangler/commands/workers/
