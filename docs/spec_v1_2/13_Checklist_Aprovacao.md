# 13 — Portões de aprovação, verificações e plano de continuidade

**Importante:** aprovação de P01–P06 e esta revisão documental **não** autorizam implementação. As metas de testes ainda não foram executadas. Separar a aprovação de arquitetura (que pode ocorrer sem programa pronto) da aprovação de piloto (que exige software e evidências reais).

## GATE D — Documentos completos antes de autorizar programação

| Item | Evidência exigida | Status 17/11/2026 |
|---|---|---|
| D-01 | Escopo e DEC-001–DEC-046 rastreados | **Concluído documentalmente** |
| D-02 | Arquitetura e responsabilidades de Cloudflare/Workers/D1/DO | **Documentado**; compatibilidade da conta pendente |
| D-03 | Dicionário relacional, invariantes e operações críticas | **Concluído em nível declarativo** no doc. 10 |
| D-04 | Contrato de rotas, campos, eventos, erros, auth e CSV | **Concluído em nível declarativo** no doc. 11; OpenAPI formal ainda pendente |
| D-05 | Política de sessões, MFA, URL NFC fixa e proteção antiabuso | **Documentado conceitualmente**; decisões de parâmetros e riscos ainda pendentes |
| D-06 | Diagrama visual e protótipos funcionais aprovados de C/R/A | **Pendente** |
| D-07 | Estratégia de backup/restore e metas de contingência | **Documentado**; viabilidade da conta e revalidação de credenciais após restore pendentes |
| D-08 | Cotas/preços publicados em fonte oficial | **Verificado** em 17/11/2026; plano/uso da conta real **pendentes** |
| D-09 | Plano de validação, testes e gates definidos | **Concluído documentalmente** |
| D-10 | Política de privacidade/termos e matriz LGPD | **Pendente validação jurídica**; não precisa simular revisão concluída |
| D-11 | URL pública por tag NFC fixa, sem reemissão para renovar sessão | **Decidido — DEC-045**; testar provisão e política anti-clonagem |
| D-12 | Retenção mensal de chamados; limpar a partir do dia 5 do mês seguinte | **Decidido — DEC-046**; preservar pendentes; validar agendamento |
| D-13 | Definir propriedade por domínio/subdomínio de cookies e CORS | **Pendente**, antes do contrato OpenAPI definitivo |

**Saída do Gate D:** um pacote tecnicamente revisado e aprovação **expressa** do solicitante para implementação. O Gate D não autoriza publicação por si mesmo.

## GATE I — Durante desenvolvimento/homologação (após autorização futura)

| Item | Evidência |
|---|---|
| I-01 | Scripts de migração D1 criados, revisados e testados sob restrições DB-01–DB-10 |
| I-02 | OpenAPI 3.x formal validado automaticamente e coerente com implementação |
| I-03 | Sessões operacionais limitadas a 3, corrida entre logins bloqueada |
| I-04 | Sessão anônima e autorização por participante com testes de acesso cruzado |
| I-05 | Testes de corrida de duas chamadas, de conclusão da conta e de fechamento manual |
| I-06 | Outbox com republicação, deduplicação de eventos e recuperação de snapshot |
| I-07 | MFA, cookies, CSRF, CSP, autorização WebSocket e revogação |
| I-08 | Medição de CPU do login no Workers Free; alternativa segura aprovada se necessário |
| I-09 | Medição real de Workers/D1/DO/R2/Workflows e análise de custos |
| I-10 | Protótipos e acessibilidade validados em dispositivos reais |
| I-11 | Backup diário configurado, falhas monitoradas, cópia íntegra, retenção 7 dias e restauração isolada demonstrada |
| I-12 | Migrações, monitoramento e reversão de versão demonstrados em homologação |

## GATE P — Antes de iniciar o restaurante piloto

- Nenhuma vulnerabilidade **crítica/alta sem mitigação aceita**; isolamento entre restaurantes e sessões provado.
- Zero duplicidades de chamados sob concorrência testada, zero perda de chamados persistidos após reconexão.
- Até 3 painéis operacionais, 30 mesas simuladas e clientes concorrentes suportados nas condições de medição aprovadas.
- Latência preliminar p95 <=2 segundos para chamadas e atualização (condições registradas); se não atingir, medir/negociar meta sem declarar sucesso falso.
- Exportação CSV com filtros de tenant/mês disponível e proteção contra fórmulas comprovada.
- Backup/restauração, política de revogação de sessões NFC e de tags bloqueadas e expurgo de registros expirados comprovados.
- Documentos legais, contratos de serviço, manual do restaurante, manual administrativo, SLA de suporte e plano de contingência revisados.
- Simulação interna bem-sucedida e aceite manual explícito da produção/piloto.

## 1. Registro das verificações pendentes (versão revisada)

| ID | Tipo | Verificação | Momento / responsável sugerido |
|---|---|---|---|
| V01 | Plataforma | Plano e consumo da conta Cloudflare, Free quotas compartilhadas | Antes de autorizar infraestrutura / TOORU |
| V02 | Plataforma | DO SQLite, Hibernation, D1 Time Travel e export API | Homologação / engenharia |
| V03 | Desempenho | CPU login + 3 operadores + 30 mesas + clientes | Homologação / engenharia |
| V04 | Contrato | OpenAPI formal validado e mensagens de erro | Final de especificação / engenharia |
| V05 | Banco | DDL, FKs por tenant, índices, migrações e carga | Desenvolvimento / engenharia |
| V06 | Design | Protótipos navegáveis, acessibilidade e textos | Antes da implementação UI / produto |
| V07 | Segurança | Sessões, NFC URL estática, MFA, WebSocket, CSP e CSRF | Desenvolvimento/homologação / segurança |
| V08 | Recuperação | Backup diário, restore isolado, revogação após restore, RPO/RTO | Antes piloto / TOORU + engenharia |
| V09 | Jurídico | Papéis LGPD, contratos, política de privacidade e bases legais | Antes de operar com dados reais / jurídico |
| V10 | Dados | Expurgo mensal de chamados e 30 dias corridos de auditoria; salvaguardas em backups e CSV | Antes piloto / engenharia e jurídico |
| V11 | Operação | Contatos de suporte, responsabilidades, horários/SLA | Antes piloto / TOORU |
| V12 | Aceite | Evidência de testes e autorização manual | Antes piloto / TOORU |
| V13 | Produto | Provisão/regravação evitada de NFC; tag copiada não se distingue da original; bloqueio mitigador | Antes do piloto / produto e segurança |
| V14 | Produto | Mês de criação, expurgo dia 5, pendentes e exceções legais | Antes do piloto / produto e jurídico |
| V15 | Plataforma | Custos de R2, Workflows, observabilidade após 01/12/2026 | Antes do orçamento/deploy / TOORU |
| V16 | Segurança | Domínios/subdomínios, escopo de cookies, CSRF e Referer | Antes do OpenAPI final / engenharia |

## 2. Minuta de aceite técnico (não assinada)

- **Projeto:** TOORU Atendimento para Restaurantes, MVP multi-tenant.
- **Referência:** pacote v1.2, docs 01–14, DEC-001 a DEC-046.
- **Status atual:** **DOCUMENTAÇÃO REVISADA, IMPLEMENTAÇÃO NÃO AUTORIZADA**.
- **Condições para futura autorização:** leitura dos contratos detalhados e do parecer, manifestação explícita do solicitante e separação dos gates D/I/P.
- **Responsabilidade:** não utilizar este registro como evidência de teste, conformidade LGPD ou capacidade de produção.

## 3. Próximas tarefas de planejamento (sem programação)

1. Consolidar escolhas técnicas pendentes: domínio canônico definitivo, compatibilidade das tags NFC em aparelhos reais e agendamento da exclusão mensal; reemissão rotativa de URL e regra móvel de 30 dias **não são mais opções**.
2. Produzir especificação OpenAPI declarativa final e revisar com produto/segurança.
3. Desenvolver protótipos navegáveis de C01–C07, R01–R07 e A01–A08 em ferramenta de design (sem criar software funcional).
4. Formalizar matriz de ameaça, política LGPD e procedimentos de suporte/backup.
5. Avaliar limites da conta real Cloudflare **com aprovação e sem pedir senhas**.
6. Realizar nova revisão documental e solicitar **autorização expressa para implementar**. Até essa autorização, nenhum repositório, ambiente, código ou deploy.


## 4. Itens adicionais de aceite v1.2
| ID | Verificação | Portão |
|---|---|---|
| D-14 | Definir domínio canônico e política de continuidade do HTTPS/URL NFC permanente | Gate D |
| I-13 | Testar `publicTagId` imutável após redefinir acesso, concluir conta, bloquear/desbloquear e após restore | Gate I |
| I-14 | Validar NFC por toque em iOS/Android, alternativa QR com **mesma URL** e acessibilidade | Gate I |
| I-15 | Simular expurgo de mês calendário no dia 5, pendentes atravessando mês, falha/retry e exportação CSV | Gate I |
| P-01 | Expurgo mensal e auditoria 30 dias independentes, comprovados com eventos e backups | Gate P |

**Situação:** DEC-045 e DEC-046 já foram definidas; permanecem pendentes decisões de **domínio definitivo**, testes NFC, agendamento/custo da rotina e validação jurídica. Arquitetura não está automaticamente autorizada para programação.
