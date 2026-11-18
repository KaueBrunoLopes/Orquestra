# 09 — Parecer de revisão técnica | TOORU v1.1

**Escopo da revisão:** pacote v1.0 (documentos 01–08) e soluções P01–P06 aprovadas. Revisão documental e verificação pública de Cloudflare, sem acesso à conta, sem execução de testes e sem código.

## 1. Síntese

**Parecer:** o MVP é **arquiteturalmente plausível** para um restaurante piloto pequeno. Sua especificação v1.0 era de alto nível e não bastava, sozinha, para execução sem ambiguidades. A versão 1.1 apresenta contratos detalhados e separa pontos aprovados daqueles que precisam de evidência. **Não equivale a arquitetura homologada.**

## 2. Achados da revisão

| Ref. | Gravidade | Achado / risco | Tratamento na v1.1 |
|---|---|---|---|
| RT-01 | Alto | API v1.0 enumerava caminhos sem payloads, autenticação, paginação e erro por rota. | Contratos HTTP em doc. 11; OpenAPI formal ainda pendente. |
| RT-02 | Alto | Modelo não especificava completamente FK de tenant, idempotência, associações por dispositivo nem ciclo de QR. | Dicionário e invariantes no doc. 10. |
| RT-03 | Alto | Login compartilhado + máximo de 3 dispositivos pode sofrer corrida em logins simultâneos. | Admissão atômica no banco e contagem de sessões ativas. |
| RT-04 | Alto | Repetir uma requisição após atendimento poderia criar novo chamado mesmo com mesma idempotency key. | Chaves persistidas e vinculação ao resultado original na janela de deduplicação. |
| RT-05 | Alto | Perda de evento WebSocket após commit e antes de publicação. | Outbox transacional; republicação, at-least-once, reconciliação e snapshot. |
| RT-06 | Alto | Restauração de backup pode ressuscitar sessões e credenciais revogadas, tags previamente bloqueadas e chamados resolvidos. | Procedimento isolado, revisão de divergências, invalidação de sessões e verificação do estado permanente das tags NFC; nunca restaurar cegamente produção. |
| RT-07 | Alto | Limite de CPU de 10 ms no Workers Free pode conflitar com verificação de senha segura. | Prova de viabilidade em homologação; não reduzir robustez criptográfica para caber no plano. |
| RT-08 | Alto | D1 Free limitado a 500 MB **por banco**, além de 5 GB por conta; ao atingir cota diária, consultas falham. | Quadro de limites e alarmes; doc. 12. |
| RT-09 | Médio | Identificador de tag NFC deve permanecer imutável; token rotativo dentro da URL quebraria tags físicas. | Separar URL pública permanente de credenciais opacas de sessão; nenhum segredo sensível na tag. |
| RT-10 | Médio | Sem autenticação formal de canal WebSocket, uma conexão pode continuar após revogação. | Verificação da sessão no upgrade e revalidação/revogação nos eventos e na reconexão. |
| RT-11 | Médio | Workers Logs Free não garante retenção de 30 dias. | Auditoria de negócio em tabela própria D1, 30 dias; logs técnicos e auditoria não são equivalentes. |
| RT-12 | Médio | Backup diário RPO 24 h e RTO 4 h são **metas**, sem teste. | Procedimento, métricas e exceção operacional documentados. |
| RT-13 | Médio | Histórico mensal implica expurgo em datas diferentes do prazo de 30 dias. | Fechar o relatório do mês por data de criação e iniciar expurgo no dia 5 do mês seguinte; preservar pendentes. Auditoria segue janela 30 dias. |
| RT-14 | Médio | Aprovação da arquitetura não deve exigir provas que só existem após desenvolver. | Gates distintos: documentação, desenvolvimento e piloto. |
| RT-15 | Médio | Preferência sonora é por restaurante, mas desbloqueio de áudio depende de cada navegador. | Configuração de som por restaurante e ativação de reprodução por dispositivo após interação. |
| RT-16 | Médio | Página pública pode vazar token QR para link externo de cardápio via Referer. | `Referrer-Policy: no-referrer` nas rotas públicas e abertura segura de links externos. |

## 3. Decisões preservadas

Não se altera: ocupação ao abrir QR em navegador real; sessão anônima por navegador; apenas participantes veem seus chamados; um chamado operacional pendente por tipo e ocupação; conta fecha ocupação; bloqueio/redefinição de acesso NFC revoga sessões sem alterar URL; até 3 dispositivos do restaurante; 24 h de sessão com alerta aos 23h45; prioridade conta; histórico mensal (expurgo desde dia 5 do mês seguinte) e auditoria de 30 dias; backup diário/teste mensal; homologação e publicação manual; simulação antes de piloto.

## 4. Delimitação dos estados de verificação

- **Aprovado:** produto, regras de operação e escolha conceitual Cloudflare.
- **Revisado documentalmente:** modelo relacional, contratos propostos, uso de WebSockets, segurança mínima e contingência.
- **Não comprovado:** comportamento concorrente real, latência, criptografia em Workers Free, limites remanescentes da conta, acesso à R2, backup automatizado, restauração e UX em dispositivos reais.
- **Dependente de terceiros:** análise jurídica dos termos/LGPD, conta Cloudflare e domínio que serão efetivamente utilizados.

## 5. Recomendação de arquitetura

**Manter** React + TypeScript, API modular em Workers, D1 como fonte única de verdade, Durable Object hibernável por restaurante, repositório privado único e homologação isolada. **Não acrescentar** serviços de infraestrutura por conveniência. Caso o limite de CPU ou a confiabilidade de backups inviabilizem o Free, tratar upgrade explícito como decisão de custo, sem contornar segurança.

## 6. Status

**Apto a revisão final de especificações e aprovação de implementação sob condições, não apto a piloto.** Verificar gates do documento 13.


## 7. Adendo v1.2 — mudanças normativas
A URL NFC estática **não deve ser uma credencial secreta**; reinicialização de sessões não altera URL nem impede que uma cópia da tag acesse o aplicativo. Se o link for divulgado, somente bloquear esse identificador (interrompendo original e cópias) ou adotar autenticação NFC criptográfica com hardware novo permite mitigar o risco de uso remoto em profundidade. A última alternativa não está no escopo.
A política de histórico é por mês-calendário de criação, com eliminação a partir do quinto dia do mês seguinte; a limpeza de auditoria permanece de 30 dias móveis. Não confundir o prazo de exportação do mês com os prazos legais de tratamento e backups.
