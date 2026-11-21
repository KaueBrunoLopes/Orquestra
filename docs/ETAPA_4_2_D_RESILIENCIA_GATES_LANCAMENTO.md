# ORQUESTRA — 4.2-D | Resiliência, carga e decisão de lançamento

> **Atualização de evidências (21/11/2026):** este é o plano inicial e suas
> células “A confirmar no CI” representam o estado na criação do documento.
> Os resultados atuais estão em `docs/ETAPA_4_2_D_RELATORIO_CONSOLIDADO.md`
> e no GitHub Actions `44959311990`: R03 Time Travel read-only aprovado,
> R04 histórico Worker (10 deploys), R05 1,8%/2,8%/2,0% da conta UTC,
> R06 Access `APP_NOT_CONFIRMED` e WAF `UNKNOWN` (P0 pendentes).
> Nenhum restore/rollback remoto foi executado. Lançamento continua BLOQUEADO.


**Escopo:** somente homologação e fixtures locais em CI. **Produção `main` intacta.**
**Política:** Free-first; nunca provisionar recursos, cobrar, exportar dados reais,
desativar proteções, restaurar D1 ou gerar grande volume de tráfego automaticamente.

## O que foi exercitado automaticamente

| Gate | Exercício | Limite | Evidência | Status |
|---|---|---|---|---|
| L01 | SQL extraído do Worker, concorrência e isolamento de 8 restaurantes | 48 mesas, 12 ondas, 576 chamados normais e 192 rápidos | `scripts/controlled_load42d.py` no CI, p50/p95 **SQLite local** | A confirmar no CI |
| L02 | Durable Object real: autorização, sessão revogada, múltiplas abas, falha em envio e ping/pong | 8 hubs isolados × 6 sockets sintéticos × 12 ondas = 576 fanouts | `services/api/test/operational42d_hub_resilience.test.ts` | A confirmar no CI |
| L03 | Drenagem REAL da outbox, versão, tenant, falha 503, reenvio e eventuais 40 por lote | 46 eventos sintéticos + casos de falha | `services/api/test/operational42d_outbox_resilience.test.ts` | A confirmar no CI |
| L04 | Snapshot SQLite, WAL, falha no meio de transação, checksum adulterado, recuperação isolada | 2 restaurantes fictícios, todas as migrations | `scripts/resilience_restore42d.py` + ensaio 4.2-B | A confirmar no CI |
| L05 | Regressões MFA, rate limits, LGPD técnica simulada, multitenancy e build | Suíte existente de GitHub Actions | `.github/workflows/ci.yml` | A confirmar no CI |

**Como ler os resultados:** CI verde comprova apenas execução local/sintética e
revisão estática do código. Os tempos locais não são um SLA do Workers, do D1,
dos WebSockets nem da Internet. Um `/broadcast` 200 com `delivered:0`
significa aceitação pelo Hub, não recebimento por um navegador. Após reconectar,
o operador busca um snapshot completo para recuperar estado.

## O que precisa ser comprovado em homologação, sem dados de clientes

Não lançar comercialmente enquanto os gates remotos P0 não forem evidenciados:

| Gate | Ensaio remoto restrito | Evidência necessária |
|---|---|---|
| R01 HTTP | Dois restaurantes fictícios + 2 operadores cada; navegadores independentes; abrir painel, atender e pedir conta sem cruzar dados | 2xx/4xx esperados, sem 5xx, sem fuga de dados, log de horário e versão do Worker |
| R02 WS | Dois operadores no mesmo restaurante e operador de outro restaurante; perda de rede via DevTools; retorno online; aba parada; sessão revogada | Atualização em ambos, painel B isolado, reconsulta de snapshot, revogada sem novos eventos |
| R03 D1 | Somente **Time Travel info** read-only em D1 de homologação; conferir proteção e viabilidade de cópia isolada | Bookmark/janela anotados SEM valores de registros; restauração em D1 remoto separadamente **só após autorização** |
| R04 rollback | Fixar commit anterior compatível, revisar migrations e preparar revert PR para branch homolog | PR de revert testado e aprovado; **não executar rollback remoto sem autorização e janela** |
| R05 cotas | Verificar Workers/D1 no Admin antes/depois dos ensaios e no dashboard Cloudflare | Workers requests, D1 rowsRead/rowsWritten, observação CPU/DO, Cron/outbox e eventuais 429 |
| R06 segurança | Cloudflare Access/WAF/secrets, isolamento HTTP/WS e revogação de credenciais | Verificação de configuração real, evidência de MFA e autorização remota |
| R07 LGPD/comercial | Retenção/contratos/termos, suporte, cobrança, onboarding, NFC físico | Aprovação jurídica e comercial; não resolvida por testes sintéticos |

### Orçamento seguro antes de executar HTTP/WS remoto

1. Confirmar que a URL pertence **exclusivamente a `orquestra-homolog`**,
   branch `chore/homolog-cloudflare` publicada, proteções Cloudflare Access,
   WAF e rate limits ativos; nenhuma credencial de cliente real.
2. Trabalhar com até **2 restaurantes fictícios, 4 mesas cada, 2 operadores por
   restaurante**, 10 minutos por cenário. Sem inventar novos estabelecimentos
   sem autorização ou contaminá-los com dados de clientes.
3. No primeiro ciclo, limitar a aproximadamente **20 ações HTTP autenticadas**
   no total, sem loops automáticos nem tráfego anônimo. Aumentar apenas após
   confirmar uso de cota, índice D1 e taxa de erros — não há teste de estresse
   contínuo autorizado nesta execução.
4. Interromper imediatamente após qualquer HTTP 5xx persistente, 429,
   mistura de tenant, crescimento anormal de outbox, degradação que atrapalhe
   outros operadores ou incerteza de custo. **Não** desativar WAF/rate limits.
5. Critérios provisórios, ainda **não medidos**: nenhuma violação de isolamento,
   nenhuma perda de chamados confirmados; verificar p95 HTTP e velocidade
   de reconsulta após reconexão, sem aprovar SLA até medir em homologação.
6. Não publicar cookies, tokens, IDs de NFC, payloads de eventos nem dados de
   usuários em issues, Actions, relatórios ou capturas de tela.

### Recuperação e rollback

**Cenário seguro já preparado:** restaurar **SQLite sintético local** em novo
arquivo, comparar SHA-256 antes de abrir, verificar integridade, FKs, mesas,
chamados normais/rápidos, identidade NFC e preservação do original.
Falha após comandos dentro de uma transação deve resultar em rollback integral.
Registro de tempo de restauração *local* serve apenas para comparar versões da
fixture; **não prova RTO nem RPO Cloudflare**.

**Ensaio remoto posterior:** consultar `npx wrangler d1 time-travel info
orquestra-homolog-db --config services/api/wrangler.homolog.toml` somente
em sessão administrativa autorizada e read-only. Confirmar primeiro o produto,
plano, janela de Time Travel e snapshot/bookmark. Não executar
`time-travel restore`, `d1 export --remote` ou `d1 execute --remote`
automaticamente. Nenhuma restauração no banco ativo. Uma nova base isolada,
mesmo dentro da cota Free, requer aprovação específica (política atual bloqueia
novas bases automáticas). D1 Time Travel restaura estado do **banco**, não
o código do Worker; reverter commit não desfaz migrations.

**Rollback de Worker:** localizar último commit homolog com CI/deploy aprovado,
verificar compatibilidade com schema aditivo, preparar PR de revert sob revisão,
executar gates no PR; somente então publicar em janela supervisionada e
validar logins, MFA, fila, operações e duas sessões por restaurante.

## Critério de liberação comercial — decisão explícita

- **P0 impeditivos:** isolamento HTTP/WS entre restaurantes, auth+MFA, nenhuma
  perda de dados, restauração segura comprovada, rollback Worker compatível,
  Cloudflare Access/WAF/secrets revisados, operação NFC física, LGPD/contratos.
- **P1 importantes:** p95 HTTP real definido e medido, reconexão sem perda de
  estado, Cron/outbox sem atrasos, observabilidade de cotas e plano de suporte.
- **Free-first:** referência Workers 100.000 requests/dia; revisão a 70% e
  decisão de upgrade até 85% da cota relevante. Consumir capacidade em
  produção requer novo aceite de custos.
- Sem piloto em restaurante real: primeiro cliente só entra diretamente em
  produção após todos os gates P0, material comercial e aprovação do responsável.

**Resultado neste PR:** novos testes de componente e ensaio sintético; remotos
R01–R07 **PENDENTES** até coleta de evidência. O CI não altera esta classificação.

## Fontes

- `docs/ETAPA_4_2_D_CARGA_CAPACIDADE_ROLLBACK.md`
- `ops/free-first-policy.json`
- https://developers.cloudflare.com/d1/reference/time-travel/
- https://developers.cloudflare.com/durable-objects/best-practices/websockets/
- https://developers.cloudflare.com/workers/platform/limits/
