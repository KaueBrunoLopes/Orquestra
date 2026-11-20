# ORQUESTRA — Prompts operacionais para a Etapa 2

Cole **um prompt por vez** no assistente com acesso autorizado ao repositório. O trabalho é sequencial; não execute todos simultaneamente.

## Contrato comum a todos os prompts

- Repositório privado: `KaueBrunoLopes/Orquestra`.
- Base atual: `chore/homolog-cloudflare`; produção/`main` intocadas.
- Pipeline: merge na branch de homologação pode disparar deploy; usar branch própria e PR para revisar.
- Referências normativas: `docs/spec_v1_2/05_Seguranca_Privacidade.md`, `06_Plano_Testes_Homologacao.md`, `07_Operacao_Backup_Suporte.md`, `13_Checklist_Aprovacao.md`, mais DEC-045 e DEC-046.
- Não invente resultados. Diferencie análise estática, teste automatizado, teste manual e verificações indisponíveis.
- Não solicite nem revele tokens, senhas ou dados reais; não use operações destrutivas no D1.
- Saída: **Status / Evidências / Achados por severidade / Correções propostas ou realizadas / Testes / Riscos remanescentes / Próximo portão**.

## Prompt 2.1 — Validação de segurança e reforço

> Atue como auditor de aplicação web React/TypeScript com API Cloudflare Workers, D1 e Durable Objects. Examine o código efetivo do Orquestra, não apenas sua especificação. Faça um inventário de endpoints e de autenticação por perfil (cliente NFC, restaurante, administrador). Revise cookies HttpOnly/Secure/SameSite, MFA TOTP/recuperação, Origin/CSRF, proteção de login, limites, revogação de sessões, autorização WebSocket, validação de corpo e headers de respostas HTML/API. Confira isolamento de segredos e segurança do GitHub Actions. Produza casos negativos concretos reproduzíveis. Classifique achados em P0/P1/P2 com arquivo e linha. Aplique só correções pequenas comprovadamente seguras em branch separada, com testes e PR; sem merge ou deploy automático por iniciativa própria. Não declarar segurança homologada antes de reproduzir cenários e coletar evidências. Retorne status de cada teste.

**Portão:** ausência de falhas críticas/altas não mitigadas e evidência de autenticação/negação de acesso.

## Prompt 2.2 — Isolamento entre restaurantes

> Construa uma matriz adversarial de dois restaurantes independentes A e B, duas mesas por unidade, clientes A1/A2 e operadores independentes. Audite cada rota protegida, SQL, FK composta, histórico/CSV, tags NFC, alteração de branding, contas, sessões, auditoria e WebSocket. Prove por testes automatizados de integração que um operador de A não pode ler nem alterar recursos de B usando IDs válidos de B; que clientes só veem seus chamados participantes; que uma sessão revogada não volta a autorizar operações. Não teste sobre dados reais. Inclua ataques de IDOR e autorização cruzada em cada categoria de rota. Corrija apenas casos comprovados, em PR isolado, e reporte cobertura por endpoint, status e evidência.

**Portão:** zero leituras e escritas cruzadas e testes repetíveis verdes.

## Prompt 2.3 — Concorrência, idempotência e consistência

> Audite o fluxo NFC→ocupação→chamado→atendimento→liberação com concorrência realista. Crie testes para: dois POSTs /open simultâneos, múltiplos chamados WAITER/BILL, deduplicação por tipo, idempotency-key repetida e divergente, dois operadores concluindo conta, liberação durante a criação de pedido, limite de 3 sessões operacionais sob logins simultâneos, outbox com publicação falha e reconciliação. Garanta os invariantes do schema D1 e confira comportamento das transações. Colete resultados e SQL esperado vs. real; não marcar teste de banco mockado como prova de concorrência real. Corrija condições de corrida verificadas, sem afetar a URL NFC permanente ou a retenção mensal.

**Portão:** zero duplicidades, zero pedidos confirmados e perdidos, máximo de três sessões válidas.

## Prompt 2.4 — Backup, restauração e retenção

> Verifique documentalmente e no código quais proteções de backup existem para o D1 do Orquestra. Confirme a elegibilidade real do Time Travel na conta; não confunda recurso disponível com backup externo testado. Proponha opção mínima viável de cópia protegida e alerta de falha, com retenção e custo. Execute prova de restauração somente em ambiente/banco descartável autorizado, nunca sobrescreva `orquestra-homolog-db`. Valide FKs, contagens, dados ativos, bloqueios de tag, sessões revogadas, chamadas pendentes, exibição/CSV e necessidade de reaplicar expurgo antes da consulta. Teste virada de mês, dia 5 no fuso do restaurante, pendentes preservados e auditoria em 30 dias. Produza runbook de rollback do código separado de recuperação do banco e medição de RTO/RPO.

**Portão:** recuperação reproduzível e segura, sem ressuscitar acesso revogado ou dados expirados.

## Prompt 2.5 — Carga, conectividade e dispositivos

> Defina e execute uma bateria controlada do Orquestra com até 30 mesas, três operadores e acessos concorrentes, aumentando progressivamente a carga sem afetar clientes reais. Meça latência p50/p95, taxa de erro, filas de eventos, consistência de pedidos, recuperação após WebSocket cair, períodos sem internet e consumo Worker/D1/DO. Meta preliminar de criação/atualização: p95 de até 2 segundos — reportar condições e resultado, não presumir aprovação. Elabore checklist manual para NFC por toque Android e iOS (inclusive fallback QR com a mesma URL fixa), navegação por teclado, legibilidade e feedback de falha. Separe testes executados de itens que exigem aparelhos físicos e permissões de conta.

**Portão:** relatório reproduzível com métricas, aparelhos e limites reais; nenhuma perda de dados sob falha.

## Prompt 2.6 — Revisão final e decisão de piloto

> Consolide evidências dos gates 2.1–2.5 com links de runs GitHub, commits, relatórios, datas, resultados e riscos remanescentes. Compare as evidências com `docs/spec_v1_2/13_Checklist_Aprovacao.md`; explicite itens antigos que foram superados por implementação e os que permanecem pendentes. Verifique domínio canônico permanente das tags NFC, operação de suporte, gestão de incidentes, backup/restauração, política de retenção e itens LGPD que exigem revisão jurídica. Prepare parecer final APTO / APTO COM RESSALVAS / NÃO APTO para um piloto de um restaurante, com condicionantes e plano de reversão. Não publicar produção nem remover Cloudflare Access de homologação sem autorização expressa do responsável.

**Portão:** parecer com evidências e autorização humana explícita para pilotar.

## Prompt curto universal de reforço (após uma falha)

> No Orquestra, o teste `[ID]` falhou com resultado `[DESCRIÇÃO]`. Examine somente os arquivos envolvidos, reproduza a falha com teste automatizado que primeiro falhe, identifique a causa raiz e faça a menor correção segura. Preserve os demais fluxos NFC, sessões, multi-tenancy e interface. Execute `npm run typecheck`, `npm test`, os testes Python e `npm run build -w apps/web`. Abra PR contra `chore/homolog-cloudflare` sem merge automático e entregue diff, evidência de testes, risco e roteiro de validação manual. Não altere `main`, banco de produção nem domínios.
