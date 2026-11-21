# ORQUESTRA — Etapa 3.8-D | Validação integrada essencial

**Data:** 21/11/2026. **Base:** `chore/homolog-cloudflare`, commit `ec70e72d742c79dac4e2b9c3a8ca390d8b84d88a`. **Produção (`main`) não autorizada.**

## Objetivo e limites

Validar os fluxos críticos em conjunto, **sem repetir os testes isolados já existentes** e sem interferir no restaurante real. Não há piloto em estabelecimento real: a primeira implantação será oficial após aprovação de todos os gates P0.

A base já possui testes SQL/Node para autenticação, isolamento, concorrência, chamados, solicitações rápidas, avaliação Google e painel. O teste novo `services/api/test/etapa38d_cross_feature_test.py` preenche uma lacuna: utiliza **os próprios comandos SQL da rota de conclusão do BILL no Worker**, sobre **todas as migrations oficiais em SQLite descartável**, com duas tags da mesma mesa, solicitação de garçom, rápido pendente, rápido já atendido e outro restaurante separado.

### Provas automatizadas da entrega

| ID | Contrato | Como é exercitado | Estado inicial |
|---|---|---|---|
| D-A01 | BILL encerra WAITER e QUICK pendentes, mas conserva QUICK atendido | SQL real da API + banco SQLite completo em memória | A executar no CI |
| D-A02 | Nenhuma modificação no restaurante B quando restaurante A conclui conta | Mesmo teste, tenants A/B e verificação de estados | A executar no CI |
| D-A03 | Conclusão do BILL revoga ambas as sessões NFC da ocupação | SQL real de revogação e fechamento transacional | A executar no CI |
| D-A04 | Segundo operador não atende novamente a mesma conta | Segunda execução do UPDATE real retorna zero alterações | A executar no CI |
| D-A05 | Convite Google só após participação no BILL na tela ativa; após conclusão, consulta pós-visita ligada ao cookie/tag | SELECT de participação e SELECT de `after-visit` extraídos do Worker | A executar no CI |
| D-A06 | Nova visita não herda pedido antigo nem convite; URL NFC permanente preservada | Nova ocupação e digest, checagem das tags e integridade/FKs | A executar no CI |

**Atenção:** CI aprovado comprova apenas essas invariantes no SQLite/local. **Não confirma** comportamento completo de Cloudflare, cookies reais, WebSockets, NFC físico, navegadores ou latência.

## Três ensaios manuais concentrados — homologação

Registre apenas `PASSOU`, `FALHOU`, `NÃO EXECUTADO` ou `BLOQUEADO`, com SHA, dispositivo e evidências sem cookies, tokens, dados reais ou URLs permanentes de tags.

### D-M01 — Jornada única da mesa (P0)

**Preparação:** restaurante fictício A; mesa fictícia com duas tags NFC previamente criadas; operador autenticado; catálogo de rápidos e link de avaliação configurados. Abra uma tag no celular A e outra no celular B.

1. A chama garçom e B solicita água (QUICK). O painel registra cada pendência corretamente, sem duplicações ao repetir toques.
2. A solicita a conta. O agradecimento e convite Google devem **entrar juntos** após a confirmação do POST, sem afirmar que a conta foi paga. O painel continua com a conta pendente/prioritária.
3. Operador conclui a conta. Verifique toast de 4 segundos **sobreposto** (não desloca KPI), liberação da mesa, fechamento das demais pendências, invalidação de ambas as sessões NFC e ausência de novos pedidos pela visita encerrada.
4. Reabra a mesma tag em nova visita fictícia. Não pode herdar a conta/pedidos/convite anterior e a URL NFC deve permanecer idêntica.
5. Na ausência de link Google ou quando desativado, o agradecimento continua, mas sem botão externo.

**Observações já informadas pelo proprietário:** fluxo de avaliação Google e toast flutuante foram testados e considerados funcionais. **Não equivalem** ao aceite de toda a jornada D-M01.

### D-M02 — Conexão e concorrência (P0)

**Preparação:** dois perfis/navegadores operadores do **mesmo restaurante fictício**, com uma pendência. Com ambos abertos, um operador atende o chamado enquanto o outro tenta a mesma ação: não pode haver atendimento duplo; dados devem convergir. Desconecte temporariamente um aparelho da rede e reconecte; confirmar atualização WebSocket/estado e ausência de pedido perdido ou duplicado. Não confundir ping visual com entrega efetiva de eventos.

### D-M03 — Segurança de tenant e suspensão (P0)

**Preparação:** dois restaurantes fictícios A/B, cada qual com tags, mesas e operadores separados. Verifique que o histórico, pedidos, conta e configuração Google de A não aparecem em B; que uma sessão expirada/revogada não executa operações; e que suspender/reativar o restaurante de teste recupera o estado do cliente sem reaproveitar sessão revogada. Usar apenas UI e endpoints autorizados, nunca adulterar credenciais reais.

## Gates e aceite

| Critério | Regra |
|---|---|
| CI `quality` verde na branch-base | Obrigatório para registrar D-A01–D-A06 como PASSOU |
| D-M01 a D-M03 | **NÃO EXECUTADOS nesta revisão**; precisam de confirmação real antes de concluir 3.8-D |
| Correções de falhas | Somente se reproduzidas; PR pequeno + CI; não alterar sem justificativa a lógica de atendimento |
| Banco D1 remoto | Proibido executar migrações de teste, restore ou operações destrutivas durante esta validação |
| `main` e produção | Preservadas; nenhum merge para produção |
| Proteções pagas do GitHub | Explicitamente adiadas pelo proprietário, não são parte desta etapa |
| Preparação comercial | Gate separado 4.1–4.4, ainda não liberado |

**Resultados finais:** preencher após o CI e os três ensaios manuais. Não declarar 3.8-D concluída com base apenas em testes estáticos ou SQLite.

## Atualização de aceite — 21/11/2026, após testes do proprietário

| Teste | Evidência | Resultado |
|---|---|---|
| **D-M01 — Atendimento integrado** | Proprietário confirmou duas solicitações individuais, pedidos reunidos no cartão e conta encerrando para todos da mesma mesa | **APROVADO pelo proprietário (manual, homologação)** |
| **D-M02 — Concorrência/reconexão** | Proprietário confirmou funcionamento do ensaio com dois operadores, chamado único e atualização após reconexão | **APROVADO pelo proprietário (manual, homologação)** |
| **D-M03 — Isolamento A/B no SQL** | Simulação automática `services/api/test/etapa38d_tenant_simulation_test.py` usando SQL do Worker, todas as migrations reais e SQLite em memória; CI `44926211600`, sucesso | **APROVADO na simulação automatizada** |
| **D-M03 — Isolamento HTTP/WS com duas sessões reais** | Nenhum ensaio autenticado com dois estabelecimentos distintos em Cloudflare nesta atualização | **NÃO EXECUTADO — permanece pendente** |

O teste automatizado de isolamento cobre dashboards e consultas rápidas, fechamento da conta, sessões, histórico, preferências, tentativas de acesso e escrita cruzadas, encerramento de pendências do A preservando o B e integridade das FKs.

**Conclusão responsável:** o fluxo funcional central está validado manualmente e o isolamento do banco está validado automaticamente. **Não afirmar que o gate de segurança HTTP/WebSocket entre tenants foi testado ao vivo**; deve permanecer no roteiro da **Etapa 4.1 — Segurança e isolamento em runtime**, antes do lançamento comercial. Esta distinção permite prosseguir com os próximos controles sem confundir simulação com prova completa de produção.
