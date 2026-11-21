# ORQUESTRA — Etapa 4.2-D | Relatório consolidado de testes e decisão de lançamento

**Data-base:** 21/11/2026. **Ambiente:** `chore/homolog-cloudflare`, Worker `orquestra-homolog`.
**Plano:** Free-first, sem novos recursos pagos, bancos, exports ou serviços.
**Produção `main`: intocada.** **Decisão comercial: BLOQUEADA** até os gates P0.

Este relatório distingue evidência real, prova sintética e exigência externa.
A palavra “aprovado” não deve ser transferida de um tipo de teste para outro.

## Resumo executivo por área

| Gate | Prova já obtida | Situação remota/operacional |
|---|---|---|
| R00 Proteção básica | 5 GET anônimos pós-deploy passam; Edge pode interceptar via Access | Aprovado na borda; **autorização interna não comprovada** |
| R01 Concorrência | Confirmação do responsável de 2 operadores A/B sincronizados e C isolado; carga SQLite 8 restaurantes, 48 mesas, 576 chamados e 192 rápidos | A/B/C validado por relato; p95 HTTP de produção **não medido** |
| R02 WebSocket | Durable Object e outbox testados com falhas; frontend real executado em rede simulada (PR #82, 214 testes Node em CI) | **Reconexão remota autenticada PENDENTE** |
| R03 D1 Time Travel | Endpoint de informações do D1 de homologação e bookmark **confirmados remotamente** no run #44958020117 | **Restore remoto em base isolada NÃO EXECUTADO** |
| R04 Rollback | Worker anterior com SQL compatível com 13 migrations atuais em SQLite isolado, PR #83 | **Rollback do Worker remoto NÃO EXECUTADO**; histórico de versões será consultado read-only |
| R05 Capacidade | **Medido remotamente:** Workers 1,8%, D1 leitura 2,8%, gravação 2,0%, conta UTC | Abaixo de 70%; CPU/DO/p95 HTTP/reconexão ainda não aferidos remotamente |
| R06 Segurança | Testes locais das 7 APIs anônimas passaram; auditoria API retornou Access `APP_NOT_CONFIRMED`, WAF `UNKNOWN` | **P0 em aberto:** Access, WAF da zona, secrets e revogação remota precisam de comprovação real |
| R07 LGPD e comercial | **LGPD e validação NFC físico aprovadas por declaração do responsável** em 21/11/2026 | Documentos não foram revisados independentemente; contratos, backup/RPO/RTO, onboarding e suporte permanecem pendentes |

### Evidência anterior já verificada

- **PR #80** — CI de carga, isolamento, outbox, Hub e snapshot SQLite.
- **PR #81 / PR #82** — smoke remoto e reconexão frontend local.
- **PR #83** — SQL de rollback local com duas organizações e 13 migrations.
- **PR #84** — validação remota D1:
  `https://github.com/KaueBrunoLopes/Orquestra/actions/runs/44958020117`;
  linha `Resultado: PASS | motivo: METADATA_AND_BOOKMARK_AVAILABLE`.
- **R01** — o proprietário informou que A/B receberam o mesmo chamado uma vez,
  C não recebeu e a conclusão sincronizou sem recarregar; não é medição p95.

## Evidência remota efetivamente coletada — GitHub Actions #44959311990

A execução de homologação publicou e rodou o smoke anônimo, Time Travel
read-only, Analytics da conta, Access/WAF e inventário Worker.
Link: https://github.com/KaueBrunoLopes/Orquestra/actions/runs/44959311990

| Checagem | Resultado real nos logs | Interpretação |
|---|---|---|
| R00 GET anônimo | `Reachability/access gate: PASS` | Bordas protegidas, autorização interna ainda inconclusiva |
| R03 Time Travel | `METADATA_AND_BOOKMARK_AVAILABLE` | Banco correto e bookmark consultável; nenhum restore |
| R04 deployments | `HISTORY_AVAILABLE`, **10** implantações | Histórico disponível; não foi feito rollback |
| R05 Workers | **1,8%** da referência Free diária UTC | Abaixo de 70% |
| R05 D1 rowsRead | **2,8%** da referência Free diária UTC | Abaixo de 70% |
| R05 D1 rowsWritten | **2,0%** da referência Free diária UTC | Abaixo de 70% |
| R06 Access Apps | `APP_NOT_CONFIRMED` | **P0 EM ABERTO:** app exato não encontrado/confirmado no escopo pesquisado; revisar Access, paths, wildcard e zona |
| R06 WAF account | `UNKNOWN` | **P0 EM ABERTO:** não é possível confirmar WAF de conta nem da zona pelo token/resultado atual |

**Importante:** `APP_NOT_CONFIRMED` não significa automaticamente Access
desativado, e `UNKNOWN` não significa WAF desativado. Podem existir outras
configurações/escopos ou permissão insuficiente. Entretanto, **não há
evidência suficiente para liberar clientes**. Os códigos HTTP de bloqueio
podem ser de Cloudflare Access e não provam MFA/autorização interna.

O novo teste de segurança executou o Worker compilado e verificou que
7 rotas protegidas sem cookies não consultam D1, que o upgrade WebSocket
anônimo retorna 401 e que POST com Origin inválido é negado. A suíte
completa do PR #85 aprovou **218 testes Node, 0 falhas**.
Esse teste local não substitui a verificação de configuração Cloudflare
e os testes com operadores autenticados remotos.

## Encerramento automatizado das Etapas 1 e 2 — pacote #88

**Execução pré-merge verificável:** GitHub Actions
https://github.com/KaueBrunoLopes/Orquestra/actions/runs/44961941313

- `npm test`: **224 testes Node aprovados, 0 falhas**.
- `node scripts/finish_42d.mjs --ci`: **7 de 7 verificações PASS**.
- R01/R02: Worker compilado real, cookies de 2 restaurantes × 2 operadores
  em D1/Hub sintéticos, isolamento de HTTP, handoff WebSocket, Origin,
  sessão expirada/revogada, MFA Admin, 100 requisições HTTP locais, e
  reconexão frontend/Hubs/filas em simulação.
- R03: crise sintética SQLite com WAL, rollback transacional, checksum
  SHA-256, restauração em novo arquivo, NFC imutável, idempotência da outbox.
- R04: consultas SQL de versão anterior sobre esquema atual e Worker
  homologação **empacotado com Wrangler `deploy --dry-run`** (não publicado
  pelo dry-run).
- CI integra essa bateria à validação e ao pré-deploy de homologação
  sem exigir novos comandos manuais do responsável.
- Runbook `docs/RUNBOOK_OPERACAO_RECUPERACAO_VERTICE.md` e prompt mestre
  `docs/PROMPT_MESTRE_AUTONOMO_VERTICE_ETAPAS_1_2.md` criados para
  continuidade sem repetição de instruções.

**Conclusão limitada, mas verificável:** Etapas 1 e 2 **executadas
automaticamente em laboratório/fixtures reais de código**, prontas para
passagem ao **planejamento do pacote comercial**, sem declarar homologação
remota com sessões válidas ou restore D1 remoto aprovados. RPO/RTO,
reconexão WebSocket sob queda de rede remota e rollback real de Worker
não são garantidos. Produção `main` não alterada e lançamento comercial
não autorizado pelo gate atual.

## R05 — capacidade e falhas observáveis

A rotina `scripts/homolog_r05_r06_readonly42d.mjs` executa somente quando
o deploy de homologação já passou pelos gates e a configuração existe.

- **Workers/D1:** reaproveita `getCapacitySnapshot` real, sem expor conta,
  token, nomes de restaurantes ou payloads. Duas consultas GraphQL agregadas
  e limitadas; se falta permissão ou o conjunto é parcial, sinal **NOT_VERIFIED**.
- **Atenção a 70%** e decisão interna a **85%**. Um limite não autoriza
  upgrade e consumo da conta inteira não equivale à conta de um restaurante.
- **Cron e outbox:** estados de `platform_job_health` e `event_outbox`
  consultados pelo System Analytics com MFA; a leitura real autenticada
  requer acesso ao Admin. Silêncio do Worker ou indicador desconhecido
  NÃO é sinal verde.
- **Lacunas:** CPU do Worker, uso Durable Objects/WebSocket, storage/billing,
  alarmes com Admin fechado, p95 HTTP real e disponibilidade externa.
  Não imputar valores numéricos sem coleta verificada.

### Condições de parada

Qualquer cruzamento de tenants, dados confirmados perdidos, HTTP 5xx persistente,
429, fila sem progresso, autorização bypass, WAF desativado ou consumo que
supere 85% sem deliberação mantém **bloqueio de lançamento**.
Não desabilitar proteções para fazer um teste passar.

## R06 — segurança e Cloudflare

A auditoria remota read-only consulta no máximo três rotas Cloudflare REST:
`GET /accounts/{id}/access/apps`, policies do **aplicativo exato de homolog**
(se encontrado) e `GET /accounts/{id}/rulesets`.
Limites da prova:
- Encontrar aplicativo Access e política explícita **não prova** MFA,
  autenticação interna, regra HTTP aplicada em todas as rotas ou todos os
  operadores autorizados.
- Um ruleset no **nível de conta** **não prova** que a zona/domínio usa WAF.
  Workers.dev e domínios customizados podem ter controles diferentes.
- Token sem `Access Apps Read`/`Policies Read`/`Account Rulesets Read`
  mantém sinal **UNKNOWN**, sem tentar conceder novas permissões.
- Política `bypass`, `everyone`, múltiplos apps com mesmo host ou
  paginação não verificada exigem inspeção manual; nenhum ID ou regra
  é revelado nos logs.
- O Worker exige cookie assinado/validado em DB para operador e admin,
  MFA no Admin e Origin nas rotas mutantes. Prova de código/testes
  não substitui inspeção de configuração Cloudflare.

## R03 e R04 — recuperação em incidente

**Cópia isolada de SQLite fictício:** já passou por checksum SHA-256,
interrupção de transação, FK, isolamento e tags NFC permanentes.
**D1 remoto:** bookmark read-only existe, mas o comando
`d1 time-travel restore` **modifica a base no lugar** e jamais será
rodado no banco de homologação ativo como "teste". Restauração em outra
base precisaria ser desenhada como provisionamento isolado e autorizada
com dados fictícios — a política atual proíbe banco remoto extra.
**Worker:** histórico de deployments pode ser consultado; reverter um
Worker não reverte migrations D1. Sem execução de `wrangler rollback`
ou `wrangler versions deploy` nesta etapa.

Plano P0 autorizado futuramente: interromper novas publicações, preservar
logs sem PII, confirmar versão/compatibilidade da schema, validar restore
isolado, preparar PR de reversão e obter aprovação expressa do proprietário
para janela e impacto. Depois verificar /admin MFA, /restaurante, NFC,
fila, outbox, Cron, sessões, e métricas antes de reabrir.

## R07 — checklist de entrega comercial e jurídico

| Necessidade | Responsável | Gate |
|---|---|---|
| LGPD (aprovação geral informada pelo responsável) | TOORU / Jurídico | **Aprovado por declaração do responsável**, sem documentação anexada |
| Retenção técnica, termos contratuais e comprovação documental complementar | Jurídico + TOORU | Pendente para revisão documental e operacional |
| Backup e restauração, RPO/RTO contratual e resolução de incidente | Técnico + Jurídico | Não aprovado |
| SLA mensurável, plano de suporte, onboarding, faturamento/implantação e cancelamento | Comercial + Técnico | Não aprovado |
| Validação NFC físico | Operação / TOORU | **Aprovada por declaração do responsável**, sem registro de aparelhos anexado |
| MFA, WAF, Access, segredos, permissões e revogação remotos | Segurança | Não aprovado |
| Go-live e aceitação de riscos documentados | Responsável TOORU | Não aprovado |


### Registro de aprovação direta — LGPD e NFC físico (21/11/2026)

O responsável da TOORU informou expressamente que **LGPD e validação do NFC
físico estão aprovados**. A aprovação foi registrada como
`owner_attestation` no manifesto `ops/launch-evidence42d.json`, com
rastreabilidade no comentário do PR #86:
https://github.com/KaueBrunoLopes/Orquestra/pull/86#issuecomment-7070648398

**Escopo preciso:** a declaração é evidência da aprovação pelo responsável,
não de uma auditoria jurídica independente, nem detalha aparelhos NFC, versões
de sistema operacional ou logs de leitura. Os gates originalmente agrupados
foram separados: LGPD e NFC aprovados; **contratos/backup/RPO/RTO e onboarding
comercial** continuam pendentes, assim como os demais P0 de segurança,
recuperação D1 e WebSocket remoto.

## Prova de não liberação

O manifesto `ops/launch-evidence42d.json` registra provas já verificadas
com **status que explicita o escopo**. Dois P0 (`lgpd_owner_signoff` e `physical_nfc_field_validation`) estão
aprovados **por declaração do responsável**; os demais exigem prova específica
e aceite. A declaração não altera autorização de go-live.
`node scripts/release_gate42d.mjs --report-only` imprime os bloqueios
no CI sem falhar o build; `--enforce` reprova quando faltar qualquer gate
(caso de uso futuro, nunca no deploy atual).

**Estado atual: NÃO AUTORIZADO PARA COMERCIALIZAÇÃO/PRODUÇÃO.**
Não há falta de teste local a repetir apenas por repetição; restam
provas remotas com contas fictícias, restaurar D1 em base separada
com aprovação, rollback real controlado e decisões jurídicas/comerciais.

### Referências oficiais

- https://developers.cloudflare.com/d1/reference/time-travel/
- https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/
- https://developers.cloudflare.com/api/resources/zero_trust/subresources/access/subresources/applications/methods/list/
- https://developers.cloudflare.com/api/resources/rulesets/methods/list/
- `docs/ETAPA_4_2_D_RESILIENCIA_GATES_LANCAMENTO.md`
- `docs/ETAPA_4_2_D_R03_R04_D1_ROLLBACK.md`
