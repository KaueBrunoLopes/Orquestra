# ORQUESTRA — Matriz de regressão e gates de segurança pré-publicação

**Data:** 21/11/2026  
**Natureza:** auditoria e caracterização do comportamento — **sem alterações na aplicação**.  
**Branch de referência lida:** `chore/homolog-cloudflare` — SHA `06fad0b7248946e9483505ed13d7c038e7e423ba`. Reconfirmar HEAD e versão publicada no Cloudflare antes de qualquer ensaio.  
**Versão estável GitHub `main`:** `18ff4f05b5b28ea14ccecc4ffbfeb71f158d86f6`.  
**Decisão de negócio:** não haverá piloto com restaurante real. O primeiro estabelecimento será integrado diretamente em **produção oficial**, **somente após todos os P0 aprovados**.

## 1. Legenda rigorosa de evidência

| Marcador | Significado |
|---|---|
| **AUTO / CONFIGURADO** | Há testes automatizados pertinentes no CI; não substituem navegador/dispositivo nem provam toda a jornada. |
| **AUTO / PASSOU** | A execução especificada do GitHub Actions terminou com sucesso no SHA especificado. |
| **MANUAL / PENDENTE** | Precisa execução em homologação, evidência sanitizada e aceite. Não presumir sucesso. |
| **EXTERNO / NÃO VERIFICADO** | Cloudflare, backup, direitos, navegador, domínio ou configuração fora do repositório ainda não comprovados. |
| **BLOQUEADOR P0** | Sem evidência ou correção aprovada, **não autorizar produção**. |

No início da matriz, a automação regular de CI executa instalação reproduzível, audit de dependências de produção, typecheck, Node/TypeScript, SQLite/Python e build. A presença dos testes **não significa** que Cloudflare hospedado, navegador real ou restauração de backup tenham sido validados.

**Referência de CI previamente observada:** [GitHub Actions #44869247091](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/44869247091) — `success` na branch isolada das salvaguardas, sem merge e sem deploy. Verificar novamente o SHA final do PR ao revisá-lo.

## 2. Matriz de regressões — P0 antes de produção

Cada cenário deve ter evidência `ID | SHA | ambiente | dispositivo/navegador | resultado | responsável | data | evidência sanitizada`. Não inserir tokens NFC permanentes, credenciais, cookies ou dados pessoais em prints/logs.

| ID | Jornada / contrato a preservar | Verificação automatizada conhecida | Evidência manual adicional | Estado |
|---|---|---|---|---|
| R01 | Tag NFC abre somente mesa/restaurante correto; GET público não abre ocupação | `schema_test.py`; `mesa_nfc_pacote1_test.py`; `sprint02_integration_test.py` | NFC + QR com mesma URL definitiva, iOS/Android e GET sem POST | MANUAL / PENDENTE |
| R02 | URL NFC física permanece imutável após edição, renomeação, liberação/revogação | `mesa_nfc_pacote1_test.py`; `schema_test.py` | Gravar/ler tag real, renomear mesa e repetir leitura | MANUAL / PENDENTE |
| R03 | Uma ocupação por mesa; duas tags/clientes simultâneos não abrem duplicadas | `concurrency_critical_test.py`; `sprint02_integration_test.py` | Dois aparelhos em condições concorrentes | MANUAL / PENDENTE |
| R04 | Chamar garçom cria 1 pendência por tipo/ocupação e reflete nos participantes | `mesa_pending_shared_test.py`; `concurrency_critical_test.py` | Clientes A e B na mesma mesa; atendimento pela equipe | MANUAL / PENDENTE |
| R05 | Conta tem prioridade acima de garçom e rápidos; concluir conta fecha ocupação e pendências | `pacote3_atendimento.test.ts`; `design38_quick_requests.test.ts`; `pacote3_fluxo_test.py` | Conta com WAITER e QUICK simultâneos, 2 operadores | MANUAL / PENDENTE |
| R06 | Solicitações rápidas obedecem catálogo/ativação/deduplicação por item e tenant | `design38_quick_requests.test.ts`; `design38_quick_requests_sql_test.py` | Editar catálogo, solicitar, desativar item em aberto, atender | MANUAL / PENDENTE |
| R07 | Ordem NFC é preferência visual isolada; não altera prioridade, estado ou ação dos botões | `design38_nfc_button_order.test.ts`; `design38_nfc_button_order_sql_test.py` | Restaurantes A/B com ordens diferentes, mobile e teclado | MANUAL / PENDENTE |
| R08 | Informações úteis/redes sociais só mostram itens públicos do tenant e bloqueiam links inseguros | `design38_guest_content.test.ts`; `design38_guest_content_sql_test.py` | Campos vazios, Wi-Fi visitante, rede social inválida, tenant B | MANUAL / PENDENTE |
| R09 | Fluxo de garçom/conta via WebSocket mantém atualização após desconexão/reconexão | `pacote3_atendimento.test.ts` e `live.ts` têm verificações parciais; não provam rede real | Desligar/religar rede e alternar app/aba em dois celulares | MANUAL / PENDENTE |
| R10 | Dois operadores não concluem o mesmo pedido duas vezes, nem vazam pedidos entre tenants | `concurrency_critical_test.py`; `tenant_isolation_test.py` | Dois navegadores autenticados, clique simultâneo | MANUAL / PENDENTE |
| R11 | Liberação manual ou em lote encerra pendências e não afeta outras unidades | `pacote35_bulk_release_test.py`; `pacote3_fluxo_test.py` | Mesa ocupada, chamadas em aberto, confirmar sincronização | MANUAL / PENDENTE |
| R12 | Sessões operador limitadas a três; quarta negada; expiração e revogação são efetivas | `concurrency_critical_test.py`; `pacote2_seguranca_test.py` | 4 navegadores/perfis, expirar e revogar durante WS ativo | MANUAL / PENDENTE |
| R13 | Admin exige MFA/TOTP; recovery codes uso único; autenticação expirada bloqueia operações | `sprint02_integration_test.py`; testes Node de segurança existentes | MFA inválido, recovery usado duas vezes, sessão expirada, MFA obrigatório | MANUAL / PENDENTE |
| R14 | Isolamento multi-restaurante inclui endpoints, telas, histórico, CSV, tags e WS | `tenant_isolation_test.py`; `pacote2_seguranca_test.py` | Tentativa negativa autorizada em homolog, com tenants fictícios | MANUAL / PENDENTE |
| R15 | CSV/histórico exporta somente dados do tenant e respeita estados/retentiva definida | `tenant_isolation_test.py`; `schema_test.py` | Exportação com período, caracteres especiais e sem formula injection | MANUAL / PENDENTE |
| R16 | JSON acima de 8 KiB e corpo malformado são rejeitados com status correto | `services/api/src/body.ts` e testes Node existentes | Enviar corpo em streaming sem `Content-Length`; verificar 400/413 | MANUAL / PENDENTE |
| R17 | Clock/polling/outbox/retention e operações Cron preservam integridade | `pacote3_fluxo_test.py`; `schema_test.py`; outros testes da suíte | Falha de envio, reprocessamento e expurgo em ambiente descartável | MANUAL / PENDENTE |
| R18 | Identidade visual, responsividade, contraste, teclado, foco, modal e sons aprovados | `design37_nfc_premium.test.ts` e testes 3.7: inspeção estrutural parcial | Capturas comparativas mobile/tablet/desktop e leitor de tela | MANUAL / PENDENTE |
| R19 | Link de avaliação Google pós-conta, quando implementado, não reativa acesso encerrado | **Não implementado/validado neste baseline**, etapa planejada 3.8-C | E2E: conta pendente vs encerrada, sessão revogada, Google externo | BLOQUEADOR antes de marcar 3.8-C concluída |
| R20 | Fluxo contínuo NFC → informações → rápidos/garçom → conta → encerramento → Google | Testes isolados não equivalem a E2E | Cenário completo em homologação; celular real + operador + Admin | MANUAL / PENDENTE |

### Gates de infraestrutura, segurança e lançamento

| ID | Condição obrigatória | Aceite verificável | Estado |
|---|---|---|---|
| G01 | GitHub Rulesets ativos em `main` e homolog, checks, revisão e bloqueio de force-push | Evidência de configuração e teste controlado de PR proibido | EXTERNO / NÃO VERIFICADO |
| G02 | Cloudflare Access/WAF, separação de Worker e D1, token mínimo e domínios | Captura sanitizada das regras e teste negativo de acesso | EXTERNO / NÃO VERIFICADO |
| G03 | Backup externo protegido e restauração de D1 em base isolada | Integridade/FKs, RPO/RTO medidos e runbook com responsável | BLOQUEADOR P0 |
| G04 | Observabilidade e alerta efetivos de Worker, D1, Durable Objects, outbox, falhas | Alerta disparado em simulação sem afetar serviço real | BLOQUEADOR P0 |
| G05 | Limites/custos: carga 30 mesas, 3 operadores e clientes simultâneos | Métricas p50/p95, taxa de erros, WS/reconexões, uso/custo | BLOQUEADOR P0 |
| G06 | LGPD, privacidade, termos, tratamento de dados e consentimentos quando aplicáveis | Parecer/aceite jurídico e documentos aprovados | BLOQUEADOR P0 |
| G07 | Domínio definitivo HTTPS antes de produzir tags físicas | Origem, cookies, TLS, links NFC/QR e não alteração da URL gravada | BLOQUEADOR P0 |
| G08 | Procedimento comercial e operacional pronto | Contratos, precificação, material NFC, onboarding, faturamento, suporte, incidentes | BLOQUEADOR P0 |
| G09 | Simulação completa em homolog e autorização explícita do responsável | Checklist R01–R20 e G01–G08 preenchido, todas falhas P0 encerradas | BLOQUEADOR P0 |
| G10 | Produção aprovada sem piloto real | Deploy com rollback ensaiado, primeiro restaurante oficial e monitoramento reforçado | NÃO AUTORIZADO AINDA |

## 3. Ordem mínima de execução (sem ambiente real de restaurante)

**Pacote 1 — somente auditoria/testes:** completar R01–R18 em cenários pertinentes de homologação; registrar lacunas reais e não refatorar para solucionar achados não reproduzidos.

**Pacote 2 — fechar etapa funcional 3.8-C:** implementar somente depois de pacote aprovado isoladamente, adicionar testes e executar R19 e R20. Não mexer em produção.

**Pacote 3 — requisitos de liberação:** comprovar G01–G08, com backup/restauração, segurança, infraestrutura e operação comercial prontas. O primeiro restaurante entrará diretamente no ambiente oficial, sem fase de piloto; o fato de não haver piloto **eleva** a exigência de homologação.

**Pacote 4 — aceite e publicação:** responsável revisa evidências, valida rollback e autoriza expressamente G09/G10. Nenhum deploy em produção antes disso.

## 4. Regras para refatorações durante esta etapa

1. **Somente leitura** enquanto os cenários não estiverem caracterizados e a revisão de arquitetura pendente.
2. Não alterar `main`, `chore/homolog-cloudflare`, D1 remoto, domínio, Worker, tags, sessão, rotas ou lógica operacional durante esta matriz.
3. Cada refatoração eventual precisa de PR `refactor/*`, base conhecida, diff pequeno, comparação de testes antes/depois, guardião ativado e revisão/aceite humano.
4. Se um cenário manual não puder ser testado, registrá-lo **PENDENTE**, jamais `PASSOU`. Bloquear produção até resolver P0.
5. Não usar senhas reais de clientes, dados pessoais, identificadores permanentes NFC ou segredos nas evidências.
6. Toda referência a auditoria histórica deve ser reconciliada com a versão atual; problemas já corrigidos não devem ser refeitos.

## 5. Registro inicial de resultados

- **Fonte inspecionada:** testes Node `design38_guest_content.test.ts`, `design38_quick_requests.test.ts`, `design38_nfc_button_order.test.ts`, `pacote3_atendimento.test.ts`, `design37_nfc_premium.test.ts`; SQL `schema_test.py`, `tenant_isolation_test.py`, `concurrency_critical_test.py`, `pacote2_seguranca_test.py`, `design38_*_sql_test.py`, `pacote35_bulk_release_test.py`, `mesa_nfc_pacote1_test.py`, `mesa_pending_shared_test.py`.
- **Conclusão:** cobertura automatizada **significativa**, com SQL real testado em SQLite temporário e testes estáticos de contrato; **não equivale** a toda a jornada E2E de produção.
- **Ausente da validação CI atual:** suíte E2E em browser real, teste de rede WebSocket/Cloudflare, captura visual, restauração externa D1, carga e revisão de infraestrutura privada.
- **Status de lançamento:** **NÃO AUTORIZADO**, pendências P0 e evidências de homologação ainda abertas.

## 6. Modelo de registro por execução

```text
ID:
Data/hora:
SHA / branch:
Ambiente (homolog/isolado):
Aparelhos e navegadores:
Preparação / tenant fictício:
Passos efetivos:
Esperado:
Resultado observado:
Evidência sanitizada (URL de relatório/captura; não expor segredo):
Responsável:
Status: PASSOU | FALHOU | BLOQUEADO | NÃO EXECUTADO
Ação corretiva / issue:
```
