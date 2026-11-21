# ORQUESTRA — Etapa 4.2-C: alertas operacionais Free-first

**Data:** 21/11/2026. **Alvo:** homologação, sem alterar main. **Implementação:** alertas internos e notificações opcionais do navegador. Nenhuma assinatura paga, serviço externo ou credencial de terceiros foi adicionado.

## Funcionamento implantado

**Admin TOORU > Início > Verificações da plataforma** (somente Admin com MFA):
- A 4.2-A já verifica API, D1, vínculos entre restaurantes, execução horária de Cron e fila de sincronização, em uma consulta autenticada.
- A 4.2-C converte esses estados em alertas com prioridade e orientação de resposta, sem expor nomes de clientes, restaurantes, tags NFC, tokens, payloads ou segredos.
- Atualiza a cada **5 minutos enquanto o Admin está aberto/visível**, além da verificação manual.
- **“Notificações do navegador”** solicita permissão por iniciativa do usuário; **desligado por padrão**. Notifica novos incidentes somente com a página aberta e visível. A mesma ocorrência não notifica repetidamente; após resolução, um novo incidente igual pode notificar.
- Se a permissão for negada ou o navegador não suportar Notification API, os avisos permanecem visíveis no painel.

| Situação | Prioridade | Como reagir |
|---|---|---|
| Diagnóstico da API indisponível | Crítico | Conferir conexão e Worker Cloudflare, sem confundir com garantia de indisponibilidade global |
| Consulta D1 falhou | Crítico | Investigar D1, limites e logs |
| Divergência de vínculos entre restaurantes | Crítico | Pausar implantações e investigar sem apagar dados |
| Cron com último resultado FAILED | Atenção | Conferir Cron Events e última execução |
| Cron atrasado | Atenção | Verificar execução, CPU e limites |
| Outbox estagnada | Atenção | Conferir eventos e Durable Objects, preservar pendências |

**Não gerar falsos alertas** para sinais desconhecidos: ainda sem execução observada, processamento recente ou consulta inconclusiva não implicam pane comprovada.

## Limites reconhecidos

1. **Não existe monitoramento externo 24×7** nesta entrega; nenhum e-mail, SMS, WhatsApp, webhook ou push com navegador fechado foi configurado. Com o Admin fechado, não há notificação.
2. Se o Worker inteiro, o D1 ou a conexão estiver indisponível, o painel pode não obter dados. A falha de verificação somente será visível se o Admin tentar consultá-la.
3. A rota pública pré-existente GET /api/v1/health informa apenas disponibilidade básica HTTP do Worker. **Não testa D1, Durable Objects/WebSocket, isolamento ou integridade**. Pode ser conectada a um monitor externo no futuro, mediante aprovação, mas não foi conectada agora.
4. O GitHub Actions executa cron do workflow agendado na branch default do repositório. Como main/produção permanece isolada e não autorizada para mudanças, não criamos um agendamento aparentemente funcional apenas na branch de homologação.
5. A funcionalidade de atendimento, pedidos, NFC, segurança e Cron não mudou; sem migrations, bancos adicionais, armazenamento externo nem serviço pago.
6. Futuramente, para alertas externos, definir canal/destinatário, frequência, SLA, limites e comprovar entrega, independentemente do Admin.

## Incidentes e critérios

- **P0 (API/D1/vínculos):** congelar publicações se houver inconsistência; verificar Cloudflare, não expor mensagens brutas com dados, tratar possível incidente LGPD.
- **P1 (Cron/outbox):** conferir execução e backlog; não excluir eventos pendentes manualmente.
- **Resolução:** validar API e painel novamente, registrar ocorrência e resultado; registrar ressalvas em runbook.

## Testes novos

O arquivo services/api/test/operational42c_alerts.test.ts valida:
- Prioridade de alertas e supressão de falsos positivos;
- ausência de vazamento de mensagens brutas;
- deduplicação e rearmamento após recuperação;
- permissão explícita para notificações, frequência, contexto MFA, suporte e bloqueios do navegador;
- respeito ao Free-first e build do frontend.

A CI e a publicação Cloudflare da branch de homologação devem permanecer verdes; a etapa **não equivale a observabilidade externa**.

## Planos para crescimento: comprar apenas quando as métricas justificarem

1. **Cloudflare Workers Paid**, mínimo de **US$ 5/mês por conta** mais eventual uso excedente: evolução inicial mais provável para remover o limite diário do Worker e ampliar cotas D1 e DO. É a **mesma assinatura base** para Workers, D1 e Durable Objects, não três assinaturas fixas separadas. Medir requisições, CPU, linhas D1 e uso WebSocket primeiro.
2. **Backups externos criptografados** (por exemplo Cloudflare R2), somente após políticas de retenção e segurança aprovadas. Há faixa gratuita de R2, mas pode haver cobrança de armazenamento e operações. Nenhuma automação ativa.
3. **GitHub Team** (tabela pública de **US$ 4/usuário/mês**) apenas se precisar de política de revisão/proteção de branches e mais colaboração. Para CI básico, GitHub Free continua opção válida.
4. **Cloudflare Pro/Business da zona** não é obrigatório pelo simples fato de migrar o Worker a Paid; contratos de domínio/CDN são independentes.
5. Avaliar upgrade ao se aproximar de **70% de cota**, formalizar proposta até 85% ou quando incidente/necessidade contratual demonstrar insuficiência. Sem assinatura automática.

Fontes oficiais:
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/d1/platform/pricing/
- https://developers.cloudflare.com/durable-objects/platform/pricing/
- https://developers.cloudflare.com/r2/pricing/
- https://github.com/pricing
- https://docs.github.com/pt/billing/concepts/product-billing/github-actions

**Pendências não encerradas:** testes remotos completos de 4.1-B; políticas Cloudflare/credenciais 4.1-C; LGPD jurídica 4.1-D; alertas externos independentes; carga/rollback 4.2-D.
