# Orquestra Efficiency — otimizações de custo da Sprint 02

## Mudanças implementadas

1. **Painel event-driven:** com WebSocket conectado, o navegador aplica os eventos completos `table.occupied` e `request.created` sem pedir uma nova cópia do dashboard. Eventos `sync.required`, payload inválido ou versões não consecutivas disparam uma consulta ao D1 para reconstrução correta. Eventos repetidos/antigos são ignorados.
2. **Segurança na sincronização:** snapshots nunca sobrescrevem versões mais novas recebidas pelo socket. As consultas concorrentes são deduplicadas; após lacuna ou erro, a sincronização é repetida quando necessário. Ao reconectar, voltar à aba ou recuperar acesso à internet, ocorre nova sincronização.
3. **Intervalos adaptativos:** sai o polling HTTP fixo a cada 15 segundos. Quando o WebSocket está conectado, o painel confirma o estado periodicamente a cada 5 minutos; se ficar desconectado, recupera via HTTP a cada 60 segundos (somente com a aba visível). O painel atualmente envia ping WebSocket a cada **20 s enquanto visível e conectado**, com prazo de **10 s** para resposta; isso ajuda a detectar conexões mortas, mas pode gerar atividade/custo no Durable Object. A frequência e o custo devem ser medidos antes de qualquer ajuste. A confirmação de snapshot ocorre a cada 5 min com conexão saudável e 60 s sem conexão.
4. **Sem reabrir socket ao trocar o som:** as preferências de áudio são lidas de uma referência atualizada, sem reconstruir a conexão.
5. **Durable Object:** um por restaurante, usando WebSocket Hibernation. Antes cada evento fazia uma consulta D1 por socket; agora uma única consulta valida todas as sessões daquela transmissão, incluindo expiração, revogação e status ativo do restaurante. Nenhum cache de autorização é mantido. Sockets inválidos são encerrados.
6. **Rate limiting público:** bindings opcionais `TAG_OPEN_LIMIT` e `CLIENT_REQUEST_LIMIT` evitam uma gravação no D1 a cada tentativa para operações de alto volume. Quando o binding não está disponível ou apresenta falha, a aplicação recorre ao limitador persistente existente em D1. Login, MFA e operações críticas mantêm sua proteção persistente. Os bindings são **aproximados e por localização** e não substituem integridade, autenticação e transações no D1.
7. **Correção de integração do Sprint 02:** a API passa a conter os endpoints de recuperação MFA que já tinham interface, migration e testes na branch anterior. São de uso único e exigem TOTP válido para regeneração.

## Estimativa de tráfego periódico (não é medição de faturamento)

Cenário: 3 dispositivos abertos por restaurante, 12 horas de uso diário, sem contar chamadas reais, eventos, logins ou consultas de recuperação.

| Quantidade de restaurantes | Antes: 15 s | Agora: 5 min, conectado | Redução teórica |
|---|---:|---:|---:|
| 1 | 8.640 | 432 | 95% |
| 10 | 86.400 | 4.320 | 95% |
| 100 | 864.000 | 43.200 | 95% |
| 500 | 4.320.000 | 216.000 | 95% |

A economia efetiva dependerá dos eventos, reconexões, consultas D1 e tarifas/limites vigentes. O painel deve ser testado com carregamento real e acessos simultâneos.

## Limitações e testes obrigatórios antes do piloto

- Validar Worker, D1, Durable Objects, WebSockets e bindings de rate limit em homologação isolada na Cloudflare; os testes automatizados usam mocks e SQLite local, não substituem homologação.
- Verificar diferença entre o tempo de detecção de falhas, a disponibilidade de rede e o tempo necessário para a recuperação de chamados.
- Registrar métricas de chamadas Worker, linhas lidas/escritas no D1, WebSocket reconexões, duração do Durable Object e latência P95.
- Rate limiting da Cloudflare é aproximado por ponto de presença: para proteção contra ataque distribuído, complementar com regras de borda/DO e não depender desse binding como trava global.
- Os identificadores `namespace_id` de rate limit presentes em `wrangler.toml` são exclusivos do ambiente atual de desenvolvimento; configurar valores distintos na homologação e produção.
- Preservar as decisões: NFC com URL imutável, até três sessões operacionais, prioridade de pedidos de conta, retenção mensal com limpeza a partir do dia 5, auditoria por 30 dias.
- Revisão de segurança, backup, experiência NFC no iOS/Android e testes de corrida real continuam pendentes antes de produção.
