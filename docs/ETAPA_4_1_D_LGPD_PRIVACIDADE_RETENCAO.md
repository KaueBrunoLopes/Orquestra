# ORQUESTRA — Etapa 4.1-D | Privacidade, LGPD e retenção

**Data-base:** 21/11/2026. **Ambiente de implantação:** `chore/homolog-cloudflare`. **Produção:** `main` não autorizada. **Status:** controles técnicos de transparência/expurgo implementados em homologação, sujeitos a CI e aceite; **não equivale à conformidade jurídica LGPD**.

## 1. Inventário de dados existente no código

Este inventário deriva das migrações D1/SQLite `0001`–`0012`, das rotas em `services/api/src/index.ts` e dos fluxos de frontend. Não pressupõe que dados internos pseudonimizados sejam juridicamente anônimos.

| Categoria | Tabelas/campos relevantes | Finalidade operacional observada | Quem acessa |
|---|---|---|---|
| Identificação e configuração de restaurantes | `restaurants` (nome, slug, fuso, URLs, aparência), `tables`, `nfc_tags`, configurações de catálogo, conteúdo, Google e botões | Identificar tenant, mesa e opções de atendimento | Admin TOORU e operador conforme escopo; metadados limitados no GET público |
| Visitas e clientes NFC sem cadastro | `table_sessions`, `client_sessions` (ID, digest de token, tag, época de acesso, timestamps) | Vincular solicitações à ocupação corrente, impedir reuso do cookie e organizar atendimento | Operador vê apenas solicitações; API limita consulta por sessão e tag |
| Chamados e participantes | `service_requests`, `quick_requests`, `request_participants`, `quick_request_participants`, `request_events`, `quick_request_events` | Chamar garçom, pedir conta ou água, manter status, impedir duplicação, auditoria operacional | Cliente vê seus chamados; equipe vê fila/histórico do próprio restaurante |
| Credenciais e segurança da equipe | `restaurant_accounts` (hash de senha), `auth_sessions` (digest de token, prazos, revogação) | Login, no máximo 3 sessões operacionais e bloqueio após troca de senha | Operador autorizado e funções administrativas específicas |
| Credenciais TOORU | `admin_accounts` (e-mail, hash, segredo TOTP criptografado), `admin_sessions`, `admin_recovery_codes` (digest/uso) | Administrar plataforma com MFA e recuperação de conta | Admin TOORU com MFA; segredo não exposto pela API |
| Segurança, eventos e auditoria | `security_rate_limits` (hash de chave/contador), `audit_logs` (ator/ação/alvo/timestamp, metadata interna), `event_outbox`, `restaurant_event_counters`, `idempotency_records` | Prevenir abuso, registrar alterações, eventos em tempo real e reenvio confiável | Sistemas internos e telas administrativas autorizadas |
| Referências externas | Links de cardápio, redes sociais, contato TOORU, Google Review | Navegação externa opcional | Cliente escolhe abrir; a plataforma não coleta nota ou texto de avaliação Google |

**Dados que a interface NFC não exige:** cadastro do cliente, nome, CPF, telefone, pagamento, geolocalização ou nota de avaliação. Isso não isenta os identificadores técnicos e os logs de proteção de dados. **Fora do D1:** logs da Cloudflare, métricas de borda, backups, provedores e eventuais transferências internacionais precisam de inventário contratual e técnico próprio.

## 2. Política técnica de retenção verificada/implantada

| Registro | Comportamento técnico | Ressalva |
|---|---|---|
| Chamados WAITER/BILL e QUICK concluídos/encerrados | O Cron existente, de hora em hora, considera dados do mês anterior elegíveis a partir do dia 5, 03h no fuso do restaurante; deleta até 100 por tenant/tipo por rodada | Pendentes são preservados. Participantes e eventos vinculados são removidos em cascata |
| Logs de auditoria | Limpeza existente após 30 dias | A adequação do prazo aos contratos, investigações e eventual obrigação legal depende de validação |
| Contadores de limitação | Limpeza existente após 2 dias | Chaves são digests SHA-256, não endereço IP em texto puro |
| Idempotência | Limpeza existente após `expires_at` | Registro de finalidade exclusivamente técnica |
| Outbox entregue | Limpeza existente após 2 dias | **Não entregue** não é apagado cegamente, para não perder eventos; monitorar backlog |
| Sessões da equipe e Admin expiradas ou revogadas | **Novo 4.1-D:** elegíveis após 30 dias do vencimento ou revogação; máximo 100 por tipo a cada execução | Sessão válida não é afetada. Não substitui a revogação imediata |
| Códigos MFA já usados | **Novo 4.1-D:** elegíveis após 30 dias de `used_at`; máximo 100/execução | **Códigos ainda disponíveis não são apagados** |
| Sessões de visitantes NFC | **Novo 4.1-D:** 30 dias após revogação ou encerramento da ocupação e **sem referências** em participantes de chamados/quick; máximo 100/execução | Visitas ativas e registros ainda vinculados não são apagados |
| Ocupações encerradas | **Novo 4.1-D:** 90 dias após `closed_at` e **sem** sessões/clientes/chamados vinculados; máximo 100/execução | Ocupações abertas nunca são excluídas por antiguidade |
| Tags NFC físicas, identidade da mesa, tenant e configurações | **Sem expurgo cronológico** | URLs NFC permanentes continuam imutáveis; exclusão/desativação de tenant exige processo separado |
| Backups/snapshots e logs gerenciados por Cloudflare | **Não controlados pelas queries acima** | Inventariar TTL, retenção, restauração e política contratual antes do lançamento |

Os prazos 30/90 dias são **parâmetros técnicos iniciais propostos**, não uma imposição da LGPD nem promessa de eliminação imediata. O expurgo é incremental: filas grandes, falhas ou vínculos ainda existentes podem adiar a eliminação. Adotar exceções legalmente justificadas e protegidas antes do uso comercial.

**Ordem obrigatória:** expurgo mensal dos chamados → seus eventos/participantes caem por FK → limpeza de sessões revogadas sem participantes → remoção de ocupações fechadas sem vínculos. O teste de banco confere as restrições e a preservação entre dois restaurantes.

## 3. Transparência na interface

A rota pública `/privacidade`, disponível também no rodapé NFC por link **somente texto**, explica os registros de operação, a finalidade, a política técnica de retenção, as fontes externas e os direitos dos titulares. Não exige login, formulário, cookie ou dados pessoais para consultar. O link utiliza `referrerPolicy="no-referrer"` para não divulgar o identificador permanente da tag.

**A página é um resumo técnico da homologação, não a política jurídica definitiva.** Não foram inventados e-mail de encarregado, número de registro, endereço, bases legais ou consentimentos. O canal comercial **Fale conosco** não é automaticamente canal de dados pessoais.

## 4. Papéis, bases legais e terceiros — decisão jurídica pendente

- **Restaurante:** normalmente decide finalidade do atendimento na mesa e responde pelas solicitações relacionadas à sua operação. **TOORU:** fornece a infraestrutura SaaS e pode ter responsabilidades próprias (contas, segurança, contratos e relacionamento comercial).
- **Não presumir** uma classificação única de controlador/operador para todos os tratamentos. Validar por operação, contrato e fluxos reais conforme orientação da ANPD.
- Documentar hipótese legal para cada tratamento. O uso do NFC para serviço não converte todo dado em tratamento consentido; não criar checkbox de consentimento sem avaliar a base legal correta.
- Formalizar contratos, anexos de tratamento/DPA, instruções, suboperadores, compartilhamento/transferência internacional, sigilo e procedimento de fim de contrato.
- Conferir Cloudflare D1, Workers, Durable Objects, logs, backups, observabilidade e suas localidades/subprocessadores antes de afirmar que os dados permanecem em determinada região.

## 5. Procedimento de direitos dos titulares — ainda operacional, não automatizado

1. **Receber e classificar** via canal formal do restaurante ou da TOORU (a definir), com número de protocolo e data, sem solicitar CPF ou documentos excessivos.
2. **Identificar controlador/competência** (restaurante, TOORU ou ambos) e encaminhar com base no contrato. Verificar identidade de modo proporcional; não expor registros de outros clientes/mesas.
3. **Localizar registros autorizados** por restaurante, sessão e janela temporal; o token/cookie não deve ser usado como autenticação permanente após encerramento.
4. **Avaliar pedido** de confirmação, acesso, correção, oposição, eliminação, anonimização ou portabilidade; verificar obrigação de conservação e impactos sobre segurança/auditoria.
5. **Executar após autorização** mediante procedimento controlado e auditável, com prévia identificação de FKs e backups. Não oferecer endpoint genérico de exclusão em massa; não apagar tags NFC para excluir dados de uma visita.
6. **Responder e registrar** a decisão e providências conforme a modalidade de pedido e prazos legais aplicáveis. Atualizar operadores/suboperadores conforme exigências da LGPD.
7. **Revisar a política** e testar restauração/retenção dos backups para que dados apagados não sejam reintroduzidos inadvertidamente.

**Pendências P0:** nomear/responsabilizar canal de privacidade e fluxo de atendimento; aprovar prazos e exceções; definir procedimento e prova técnica para exportação/exclusão individual após validação jurídica.

## 6. Procedimento de incidente de segurança

1. Detectar e registrar UTC, sistemas afetados, tenant, categoria de dados, extensão, evidência e responsáveis, em local protegido **fora de canais públicos**.
2. Conter, revogar tokens comprometidos e avaliar impacto sem apagar evidências; tratar notificações de restaurantes e fornecedores com prioridade.
3. Determinar controlador responsável e risco/dano relevante; coordenar comunicação TOORU-restaurante sob contrato.
4. Quando aplicável, o controlador deve comunicar a ANPD e titulares **em até 3 dias úteis** do conhecimento do incidente relevante, ressalvadas regras específicas. Preparar informações exigidas pela Resolução CD/ANPD 15/2024, sem prometer silêncio ou prazo maior.
5. Documentar investigação, medidas, comunicações, decisão e prevenção de recorrência. Testar o procedimento e contatos antes de produção.

**Referências oficiais para a revisão jurídica:** Lei 13.709/2018 (LGPD), especialmente arts. 5, 6, 15, 16, 18, 37, 41, 46 e 48; Resolução CD/ANPD nº 2/2022 (pequeno porte, conforme elegibilidade); Resolução CD/ANPD nº 15/2024 (comunicação de incidentes); orientação da ANPD sobre agentes de tratamento.

- LGPD: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm
- Guia de agentes: https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-orientativo-para-definicoes-dos-agentes-de-tratamento-de-dados-pessoais-e-do-encarregado
- Incidentes: https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis

## 7. Gate de aceitação

**Técnico (automatizado):** `services/api/test/security41d_privacy_retention_test.py` executa todas as migrations + SQL real de limpeza; `services/api/test/security41d_privacy_retention.test.ts` verifica prazos, ordenação do Cron, segurança de FKs, preservação de NFC e transparência pública. CI TypeScript/Node/Python/build deve passar antes do merge; somente homologação.

**Operacional/jurídico (PENDENTE):** confirmar encarregado/canal conforme porte e operações, controlador/operador, bases legais, direitos, contratos, fornecedores, backups, tratamento de incidentes e documento final com revisão especializada. Os testes de endpoints remotos e de WebSocket 4.1-B também continuam pendentes nos vetores não testados.

**Não afirmar "100% LGPD"**, não migrar `main` e não lançar comercialmente enquanto existirem pendências P0.
