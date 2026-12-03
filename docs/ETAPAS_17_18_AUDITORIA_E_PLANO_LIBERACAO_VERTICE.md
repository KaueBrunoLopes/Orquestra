# Vértice — Etapas 17 e 18: auditoria e plano de liberação controlada

Data: 03/12/2026. Candidato: PR #125 (branch `claude/project-thread-ma6za0`), que agora incorpora o PR #123 (backup pós-expansão, baseline 30). Homologação publicada continua em `9245cd7dde50829f00ff85a2bf9a0179992bdaa0`; `main` continua em `18ff4f05b5b28ea14ccecc4ffbfeb71f158d86f6`. Nenhum deploy, migração remota, etiqueta, variável ou alteração em `main`/homolog foi feito nestas etapas.

Escopo das provas: revisão de código e execução local (Worker real em Node + D1 local Wrangler descartável, dados fictícios). Nada aqui comprova comportamento da Cloudflare remota.

## Etapa 17 — Auditoria de segurança, recuperação e operação

### 17.1 Segurança (revisão de código + testes locais)

| Controle | Onde | Resultado |
|---|---|---|
| Sessão da equipe presa ao aparelho | `verticeStaffAuth` em `services/api/src/verticeStaffRoutes.ts` | Exige cookie de sessão **e** cookie do aparelho; compara o digest do aparelho; membro `ACTIVE`, aparelho `AUTHORIZED`, restaurante `ACTIVE`, módulo staff ligado; sessão expirada ou revogada → 401. OK |
| Cookies | `staffCookie` | `HttpOnly; SameSite=Strict; Secure` (fora de desenvolvimento). OK |
| CSRF | `auth/requestSecurity.ts` | Token = SHA-256 por escopo (`staff-session`, `restaurant-staff-management`, `restaurant-catalog`, `client-order`, `admin-vertice-modules`), comparação em tempo constante, exigido em POST/PUT/PATCH/DELETE. Origem conferida (`Origin` + `Sec-Fetch-Site`). OK |
| MFA | `crypto.ts`, rotas de staff | TOTP com janela ±1 e anti-replay (último passo gravado); chave AES-GCM de 32 bytes validada sem vazar valor; 10 códigos de recuperação; limite 5 provas/15 min; sem reset arbitrário (regra do projeto). OK |
| Permissões | `canStaffPerform`, `staffMay` | Gerir equipe, configurar operação e estorno exigem gerente com MFA; ações financeiras só caixa/gerente; baixa (WRITE_OFF) só gerente com MFA. OK |
| Novo ajuste no fechamento básico (F1) | `verticeFinanceRoutes.ts` (`basic/adjust`), `verticeFinance.ts` | Só com Pedidos ligado e Caixa avançado desligado; exige `VIEW_BILL` + `APPLY_REFUND`; só `CANCEL_ADJUSTMENT` de item realmente cancelado da comanda; valor limitado ao saldo; revisão esperada e chave de idempotência; mesma chave com outro conteúdo → conflito. Garçom e cozinha recebem 403 (simulação). OK |
| Isolamento entre restaurantes | Todas as consultas escopadas por `restaurant_id` do principal | Simulação com restaurante de controle: nenhum acesso cruzado, contagens do controle inalteradas. OK |
| WebSocket | `index.ts` (`/api/v1/vertice/stream`), `hub.ts` | Exige sessão, permissão (`VIEW_TABLES` ou `VIEW_KDS`) e origem exata; a cada evento as sessões são revalidadas e as revogadas são fechadas (1008); equipe recebe só `sync.required`, sem dados. OK |
| Cabeçalhos | respostas JSON | `no-store`, `nosniff`, `X-Frame-Options: DENY`, `no-referrer`. OK |
| Dependências | `npm audit --omit=dev --audit-level=high` | 0 vulnerabilidades (03/12/2026). OK |

Suítes locais verdes no candidato: typecheck, `npm test` (283), prova D1 P7, simulação do piloto (230 verificações), 5 testes Chromium, `check_free_first`, gates Python. CI do PR #125 verde em `fe18bdb` (quality 46999559992 e 46999513801, browser 46999560044, synthetic 46999559990).

**Achados (nenhum bloqueia a homologação; avaliar antes do comercial):**

1. Um WebSocket de sessão revogada só é fechado no próximo evento do restaurante. Até lá não recebe nenhum dado. Aceitável; manter registrado.
2. Listas sem paginação: fechamento básico até 500 mesas e 500 itens cancelados, KDS 500 (consulta 501 para detectar excesso), catálogo 150/750, transferências 750. Suficiente para o piloto; rever antes de restaurantes grandes.
3. Sem `cf-connecting-ip` (fora da borda Cloudflare) os limites de tentativa usam um balde comum `unknown`. Não ocorre atrás da Cloudflare.
4. Não comprovados remotamente: Cloudflare Access (`APP_NOT_CONFIRMED`) e WAF (`UNKNOWN`), autenticação HTTP/WS com cookies reais, reconexão/revogação WS remota, latência/CPU reais. O smoke remoto só faz GET anônimos.

### 17.2 Recuperação

- Backup TOORUBK1 local executado em 03/12/2026: modo `synthetic` (15 migrações) e `synthetic-prefix` (30 migrações) com export D1 local, cifra, restauração isolada em D1 local + SQLite, comparação byte a byte e `sha256sum -c` → OK. Gate de recuperação (`vertice_backup_gate_test.py`) e teste de formato/adulteração (`vertice_backup_crypto.test.ts`) → PASS.
- **Achado importante:** o gate de deploy que está hoje em `chore/homolog-cloudflare` ainda exige backup da branch antiga `ops/vertice-d1-backup-actions` com **15** migrações. Como a homologação já tem 30, nenhuma publicação nova passaria. O PR #123 corrige isso (baseline 30, branch `integration/vertice-pos-homolog-backup-2026-12-02`, sem exceção GPG). Por isso o #123 foi mesclado neste candidato (conflito só no documento de contexto, resolvido mantendo o texto mais novo). Testes de backup repetidos no candidato mesclado → OK.
- PR #123: draft, head `bb58fbf`, CI verde, mergeable. **Backup real com baseline 30 nunca foi executado.** Ele só roda pela etiqueta `vertice-backup-homolog` aplicada pelo Kaue no PR #123 (o verificador exige essa branch e o ator `KaueBrunoLopes`), exporta o D1 de homologação sem migrar nem publicar e vale por 24 h.
- Limites conhecidos: Git não recupera D1, secrets, Access/WAF, Durable Objects nem mídia NFC; o Time Travel do D1 é uma janela móvel, não backup. Perda total do MFA sem códigos de recuperação não tem reset arbitrário (decisão do projeto).

### 17.3 Operação

- Publicação na homologação é bloqueada por gates: SHA aprovado (`VERTICE_HOMOLOG_APPROVED_DEPLOY_SHA`), CI do SHA exato, evidência de backup ≤ 24 h (`VERTICE_HOMOLOG_BACKUP_RUN_ID`), migrações só no D1 de homologação, smoke pós-deploy e consultas somente leitura de consumo/versões.
- O candidato não traz migração nova (continua 30). Rollback de código = voltar para a versão anterior do Worker de homologação; o D1 não precisa voltar.
- Rollback funcional: desligar os módulos Vértice do restaurante pelo Admin (exige não haver ocupações nem comandas abertas quando envolve Pedidos/Caixa; desligar Equipe revoga todas as sessões). Módulos continuam OFF por padrão.
- Infraestrutura gratuita; nenhum serviço pago.

## Etapa 18 — Checklist e plano de promoção controlada

### Fase A — Homologação (candidato PR #125 com #123) — CONCLUÍDA em 03/12/2026 (deploy 47005562589, homolog em 5f0fa2c)

1. [x] CI verde no SHA exato do candidato (Claude acompanha).
2. [x] **Kaue:** aplicar a etiqueta `vertice-backup-homolog` no PR #123. Só exporta e confere o backup; não publica. Claude confere o artefato e o relatório.
3. [x] **Kaue:** autorizar a publicação do SHA do candidato. Na mesma janela de 24 h do backup, definir as variáveis `VERTICE_HOMOLOG_APPROVED_DEPLOY_SHA` (SHA do candidato) e `VERTICE_HOMOLOG_BACKUP_RUN_ID` (run do passo 2).
4. [x] Promoção da homologação por fast-forward sem force, com SHA esperado `9245cd7`, para o SHA do candidato. O deploy automático roda os gates; nenhuma migração nova.
5. [x] Conferir smoke, versão publicada e que restaurantes reais seguem com módulos OFF.

### Fase B — Aceites humanos indispensáveis

1. [x] Aceite visual do tema Blue Gray (painel do restaurante /restaurante, modos claro e escuro) — aprovado pelo proprietário em 03/12/2026.
2. [ ] Teste de impressão física — **pendente por falta de impressora**. Bloqueia só a liberação comercial do módulo de impressão manual. Alternativa parcial sem hardware: "Salvar como PDF" no diálogo do navegador (prova fluxo e layout, não prova papel térmico, driver ou corte). Fazer com impressora real no primeiro restaurante piloto.
3. [x] O backup real da Fase A, passo 2 — run 47002786393.

Tudo o mais do piloto (passos 5–13) já foi coberto pela simulação automática; não exige repetição manual.

### Fase C — Liberação comercial (produção, `main`) — NÃO autorizada

Critérios de entrada (todos obrigatórios, com evidência):

1. Fases A e B concluídas e homologação estável após a publicação.
2. Cloudflare Access e WAF confirmados no ambiente de produção, sem quebrar as rotas públicas NFC e o WebSocket.
3. Backup de produção com credenciais próprias (separadas da homologação e do Revendas), executado e restaurado isoladamente antes de qualquer migração.
4. Plano das migrações 0016–0030 em produção: backup imediatamente antes, aplicação aditiva, verificação de schema, rollback de código preparado.
5. Teste autenticado remoto de HTTP/WS (cookies reais, revogação, reconexão) e medição de latência/CPU.
6. Módulos OFF por padrão em todos os restaurantes; ativação por restaurante, um piloto real por vez, com autorização expressa do Kaue.
7. Monitoramento de consumo dentro do plano gratuito e critérios de reversão definidos (desligar módulos; voltar versão do Worker).
8. Autorização expressa do Kaue para a promoção de `main`, com SHA exato.

Critérios de reversão durante o piloto real: erro que bloqueie atendimento, divergência financeira, vazamento entre restaurantes ou falha de autenticação → desligar módulos do restaurante e voltar a versão do Worker; preservar D1 e evidências.
