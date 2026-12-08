# Runbook de operação e recuperação — Orquestra Restaurante

**Revisão 08/12/2026, checkpoint UX21 + SEC01 + REF-00.** Veja as seções 7–9 do [contexto vigente](CONTEXTO_ATUAL_VERTICE.md) para deploy, backup e rollback. Use [auditoria e backlog](ARQUITETURA_E_REFINAMENTO.md) para evidências e pendências. O restante deste arquivo é histórico de procedimentos; estados de aprovação, caminhos antigos e formato GPG não são vigentes.

## Procedimento operacional vigente

- Release SEC01 + UX21: homolog 48075546887, produção 48076277191. Verificar SHA corrente antes de incidente; não reexecutar importação Tomschef nem bootstrap.
- Backup real homolog: etiqueta vertice-backup-homolog aplicada pelo proprietário ao PR, CI/navegador do SHA exato, exportação cifrada TOORUBK1, restore D1 local e hash. Artefato privado 90 dias, gate válido 24h, cópia independente e frase separada no cofre. Backup mais recente no checkpoint: 48073565856. Não serve para produção. Exceção de migração 0037 já contemplou backup próprio; novos schemas precisam plano próprio. Não exportar dados reais para CI fora do workflow autorizado.
- MFA Admin: se INVALID_MFA_CODE, preservar sessão válida, verificar relógio automático, ambiente/conta e código novo; respeitar rate limit. Usar código de recuperação existente de forma privada. Não desligar MFA, não manipular sessão, não rodar reset-admin-mfa-homolog em produção nem trocar ADMIN_ENCRYPTION_KEY global. Se não houver fatores ou sessão, proprietário autorizado deve seguir recuperação controlada no ambiente correto, gerar código de uso único com entropia criptográfica e armazenar somente hash via procedimento revisado; não transmitir valores pelo chat/GitHub. Incidente anterior recuperado; causa não comprovada. SEC01 publicada e reconfiguração informada pelo proprietário; guardar códigos e testar novo login independente. Não confundir gerente (PIN/aparelho) e Admin (MFA).
- Falha de deploy: não repetir cegamente; conferir job, SHA, destino, backup, migração e health. Corrigir em candidato novo, revalidar. Se Worker já foi publicado e smoke falhou, classificar incidente, não assumir versão anterior. Não fazer force/rollback/migration down automaticamente.
- Incidente de isolamento, corrupção ou financeiro: congelar mutações e publicação, preservar evidências sanitizadas, informar responsável, plano de contenção/reversão compatível. Restore apenas em base independente autorizada; conferir integridade, FK, tenant, ocupação, ledger, tags, RPO/RTO. Não alterar base ativa.
- REF-02: candidato de revalidação explícita de sockets; falha de notificação não desfaz revogação D1. Consultar [relatório](REF02_SEGURANCA_OPERACIONAL.md) antes de declarar disponibilidade. Evidência remota autenticada, WAF/Access e rollback/restore separado permanecem pendentes. Não declarar aprovação com CI local, simulação ou run skipped. Nenhum valor de secret, PIN ou código de recuperação deve ser registrado.

## Runbook anterior (histórico de 21/11/2026; não é status vigente)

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
