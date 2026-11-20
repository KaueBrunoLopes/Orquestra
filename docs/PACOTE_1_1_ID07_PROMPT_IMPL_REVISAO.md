# Prompt de implementação, revisão e aceite — ORQUESTRA P1.1 + ID 07

**Use este prompt integralmente como instrução de revisão técnica.**

> Você é responsável pelo QA/SRE e arquitetura de um SaaS multi-restaurante em Cloudflare Workers, D1, Durable Objects e React. Analise **somente** o PR do Pacote 1.1 mais o contador de espera ID 07, cujo destino é `chore/homolog-cloudflare`. Não altere design, não crie funcionalidades extras e não repita os 70 testes originais. Nunca afirme que uma execução não realizada passou. Tenha como fonte o código atualizado, a documentação `docs/PACOTE_1_1_ID07_PLANO_E_INTEGRIDADE.md`, as issues #14/#15/#16 e os logs atuais do GitHub Actions. Entregue evidências para cada critério.

## ETAPA A — inspeção e proteção de escopo (obrigatória)

- Identificar SHA base e SHA final, lista de arquivos modificados e impacto.
- Confirmar que as mudanças ficaram em `apps/web/index.html`, `apps/web/src/main.tsx`, `apps/web/src/cliente/Cliente.tsx`, utilitário de aviso, `apps/web/src/restaurante/Restaurante.tsx`, utilitário de tempo, `services/api/src/domain.ts`, `services/api/src/index.ts`, testes, CI e documentação.
- **Bloquear** qualquer diff não explicado em D1 migrations, `services/api/wrangler*.toml`, Cloudflare secrets, GitHub permissions, CSS, branding, MFA, `main`, Worker institucional TOORU ou produção.
- Inspecionar a superfície pública da API: GET de pedidos continua autenticado via `clientAuth`; agregar apenas `tableWaiterPending` com filtro `restaurant_id`, `table_session_id`, `type='WAITER'`, `status='PENDING'`; nunca retornar ID, token, horário ou identidade de outro cliente.
- Garantir ordem de fila **BILL antes de WAITER**, índice único de pendência, idempotência e áudio sem regressão. Conferir se o relógio usa `serverTime` em vez de confiar apenas na hora local.

## ETAPA B — testes automatizados obrigatórios

Executar/inspecionar no commit final:
```sh
npm install --no-audit
npm run typecheck
npm test
python services/api/test/schema_test.py
python services/api/test/queries_test.py
python services/api/test/sprint02_integration_test.py
python services/api/test/tenant_isolation_test.py
python services/api/test/concurrency_critical_test.py
python services/api/test/mesa_nfc_pacote1_test.py
python services/api/test/mesa_pending_shared_test.py
python services/api/test/branding_schema_test.py
npm run build -w apps/web
```
Verificar que ambos workflows — `ci.yml` e `deploy-homolog.yml` — incluem o teste SQL novo. **Não marcar como aprovado caso algum comando falhe**.

## ETAPA C — quatro jornadas funcionais focadas

**J1 — títulos (#14).** Abrir em duas abas `/admin` e `/restaurante`, antes e depois do login, e `/t/{id}`. Esperado: títulos distintos e sem divulgar o identificador NFC; atualização sem F5; nenhuma modificação de layout.

**J2 — aviso compartilhado (#15).** Criar duas tags A/B da MESMA mesa no mesmo restaurante e abrir em **dois aparelhos/perfis diferentes**; criar chamado WAITER na A. Esperado: em até 10 s na aba B aparecer “Esta mesa já chamou o garçom. Nossa equipe foi avisada e logo irá até vocês.” Clique B deve continuar com **um único** chamado operacional; resposta `sharedOperationalRequest=true` e aviso correspondente, sem duplicar o som. Cliente A vê confirmação própria. Concluir no painel; as duas interfaces param de mostrar a pendência e podem solicitar novamente. Repetir com uma segunda mesa e outro restaurante para confirmar ausência de vazamentos. Pedir a conta deve continuar independente e prioritário. Testar concorrência de dois cliques próximos no tempo e reconexão.

**J3 — suspensão/reativação (#16).** Com A/B ativas em dois aparelhos, suspender restaurante no Admin. Verificar indisponibilidade e ausência de pedidos aceitos, sem F5. Reativar restaurante; abas visíveis e online devem recuperar a interface após no máximo um ciclo de recuperação (meta 10 s), criando **novas sessões válidas por tag**, enquanto cookies/sessões antigas continuam revogados. Verificar que `opening.current` é sempre liberado no `finally` e que `closedRef` não sela suspensão como atendimento encerrado. Em contraste, concluir conta ou liberar mesa manualmente deve continuar terminal; **não reabrir automaticamente**. Repetir cenário com uma tag bloqueada individualmente, uma mesa bloqueada, outra mesa ativa e um restaurante diferente. Restaurantes não devem interferir entre si.

**J4 — tempo de espera (#07).** Abrir chamado WAITER e BILL em mesas válidas; verificar contador do painel atualizado a cada ~5 s sem F5 e sem tráfego D1 adicional causado pelo cronômetro. Duração deve ser calculada a partir do `created_at` e calibrada por `serverTime`. Validar 0 s, 1 min+, 1 hora+, horário do aparelho desajustado, reconexão/snapshot e conclusão (contador desaparece junto ao chamado). Garantir que a ordem BILL/WAITER e FIFO permanece idêntica; não expor contador ao cliente.

## ETAPA D — contraprovas de integridade

- **Segurança:** MFA da TOORU, 3 logins operacionais, cookies HttpOnly/SameSite e Origin/CSRF intactos; não inventar sessão sem autenticação.
- **Dados:** nenhuma migração, nenhuma mudança de esquema, nenhuma mutação extra de D1 para mensagens ou contador; histórico e CSV preservados.
- **NFC:** IDs e URLs permanentes, bloqueio por tag, bloqueio global, reset, substituição e sessões encerradas permanecem íntegros.
- **Resiliência:** evitar requisições em abas ocultas/offline; impedir respostas de GET antigas de sobrescreverem uma nova sessão; impedir repetição involuntária do POST /open por eventos de visibilitychange; não mascarar um 403/410 legítimo.
- **Escopo:** não tocar design, CSS, Worker/DB de produção, DNS, `TOORU_LP` ou `main`.

## ETAPA E — evidência, decisão e rollback

Responder com tabela:
`ID | Teste | Esperado | Resultado observado | Evidência (run/commit/log) | Status`.
Usar apenas `PASSOU`, `FALHOU`, `BLOQUEADO`, `NÃO EXECUTADO`.

- Informar versão e URL do Worker de homologação, CI e deploy, separando testes automatizados do aceite manual.
- Se uma jornada falhar, registrar causa, severidade, arquivo/linha e correção mínima; NÃO marcar concluída por analogia a teste local.
- Se CI/deploy tiverem falha, **não publicar**; se falha pós-deploy, reverter Worker para versão anterior mantendo D1 e o histórico intactos.
- Não fechar issues nem declarar produção aprovada sem evidência da jornada e decisão do responsável.
- Terminar com parecer objetivo: **apto para homologação**, **homologação publicada aguardando aceites**, ou **bloqueado**.

Não usar credenciais reais, dados de clientes reais ou informações sensíveis em logs/capturas.
