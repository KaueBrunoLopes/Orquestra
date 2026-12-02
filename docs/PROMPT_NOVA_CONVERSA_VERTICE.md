# Vértice — Prompt para iniciar nova conversa

Copie o texto abaixo para um novo chat com acesso ao GitHub. Este arquivo é apenas um atalho; o estado factual está no documento de contexto.

---

Estamos retomando o **Vértice (TOORU)**, repositório privado `KaueBrunoLopes/Orquestra`. Acesse o GitHub e **leia primeiro** `docs/CONTEXTO_ATUAL_VERTICE.md` na branch `feat/vertice-p2-login-staff`, depois o documento-mestre aprovado e o plano técnico. Confira branches, PRs, CI e progresso real antes de agir. **Não recomece o projeto nem repita tarefas concluídas.**

Siga o método mais ágil usado no repositório `KaueBrunoLopes/orquestrador_revenda_geladeiras`: módulos, PRs curtos, CI/E2E e backup/deploy controlados. **BitLocker não é requisito**: priorize a construção do backup D1 criptografado e restore isolado via GitHub Actions; **não faça migrations remotas antes de provar recuperação**. Continue o desenvolvimento em branches sem tocar `main`/produção até autorização.

A expansão tem P0/P1 e backend P2/P2-B em PRs #101–104; faltam interfaces e MFA de funcionários, P3–P7. Adicione a trilha **P2-UX**, redesign **somente visual** do painel `/restaurante` com o Figma *Task Boards Dashboards — Community* (Blue Gray, frame `5094:11688`) usado no Revendas, **sem alterar chamados, sons, ações, APIs, sessões, NFC, WebSocket ou lógica**. Trabalhe em paralelo onde seguro, teste regressões e atualize a documentação após cada entrega. Só me peça configurações, credenciais inseridas diretamente nos serviços ou decisões estritamente indispensáveis; **nunca peça segredos no chat**. Responda resumidamente com o que verificou, fez, próximo passo e bloqueios reais.

---

**Fonte:** `docs/CONTEXTO_ATUAL_VERTICE.md`. **Escopo:** continuação técnica, não autorização de deploy ou contratação.
