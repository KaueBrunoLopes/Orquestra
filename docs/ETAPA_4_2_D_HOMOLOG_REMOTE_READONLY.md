# ORQUESTRA — 4.2-D | Prova remota segura e roteiro dos operadores

**Alvo único:** `https://orquestra-homolog.kauenegeko.workers.dev`.
**Branch:** `chore/homolog-cloudflare`. **Proibido:** produção/`main`, dados reais,
restauração remota, exportação D1, usuários reais, novos planos pagos.

## 1. Prova remota GET-only (após publicação)

O job `.github/workflows/deploy-homolog.yml` só publica quando a variável
`ORQUESTRA_HOMOLOG_DEPLOY_ENABLED` estiver exatamente em `true`. Se publicar
com sucesso, executa **cinco GET sem Cookie, sem Authorization, sem login,
sem abrir WebSocket e sem criar qualquer registro**:

| Rota de homologação | Resposta esperada | O que prova |
|---|---|---|
| `/` | 200, ou 30x/401/403 quando há Cloudflare Access | Host acessível ou protegido na borda |
| `/api/v1/restaurant/dashboard` | 401/403, ou redirect de Access | Dados de operadores não são públicos |
| `/api/v1/restaurant/stream` (sem Upgrade) | 401/403, ou redirect de Access | Não abriu sessão WebSocket sem autenticação |
| `/api/v1/admin/restaurants/catalog` | 401/403, ou redirect de Access | Cadastro de restaurantes não é público |
| `/api/v1/admin/capacity-usage` | 401/403, ou redirect de Access | Métricas de conta não são públicas |

- Qualquer HTTP 200 na API protegida, 429, 404, 5xx ou indisponibilidade
  da rota reprova o smoke. Redirecionamento pela Cloudflare Access é aceito
  como **proteção da borda, não prova de autorização do Worker**.
- Limite máximo: 2 tentativas por rota, timeout 6,5s por tentativa,
  apenas na homologação fixada no código.
- O relatório inclui somente caminho estático, código HTTP, classe do resultado
  e contagem de tentativas. Não captura resposta, headers sensíveis, cookies,
  tags, payload, nome do restaurante, IP ou credenciais.
- O teste local `node --test scripts/homolog_readonly_smoke.test.mjs` usa
  `fetch` simulado, sem nenhuma chamada remota. Só o pós-deploy roda o GET real.
- **Não afirmar teste remoto aprovado** apenas porque o CI aprovou: conferir
  o step **Smoke remoto pós-deploy, apenas leitura e sem credenciais** no
  workflow de publicação. Se o deploy estiver desabilitado, o resultado
  permanece **NÃO EXECUTADO**.

## 2. Teste autenticado limitado (duas empresas fictícias)

**Não automatizado nesta entrega:** não estão disponíveis os cookies das
sessões nem credenciais de contas fictícias nesta sessão. Não inserir senhas
em GitHub, scripts ou conversa. Não criar restaurantes sem aprovação.

Operação manual e assistida, **até 20 ações autenticadas somando os cenários**,
com 2 restaurantes exclusivamente fictícios, 2 operadores de cada e até
4 mesas por estabelecimento. Usar navegador A/B/perfil independente:

1. Confirmar no Admin que ambos os estabelecimentos são **fictícios** e
   pertencem a homologação; sem clientes reais. Registrar consumo Workers/D1
   antes do teste, e o estado do Cron/outbox em System Analytics.
2. Abrir duas sessões independentes do mesmo restaurante e uma sessão do
   outro restaurante. Validar dashboard, sessões e contagem de chamados.
3. Pelo NFC sintético de uma das mesas, criar 1 chamado de garçom; confirmar
   que os dois operadores desse restaurante recebem e que o outro restaurante
   **não** recebe. Concluir o chamado, verificar sincronização nos dois painéis.
4. Repetir uma chamada de conta e uma solicitação rápida. Validar a prioridade
   de conta, deduplicação, ausência de eventos duplicados e histórico.
5. No segundo navegador, desligar internet pelo DevTools > Network > Offline,
   acionar solicitação pelo primeiro, reativar rede e confirmar que o segundo
   faz **snapshot atualizado** e mostra o estado real, mesmo se perdeu o evento.
6. Revogar uma sessão de operador pelo fluxo administrativo próprio e verificar
   que ela não recebe novas alterações; testar novo login com conta de testes.
7. Anotar somente **passou/falhou, timestamps, status HTTP, versão do Worker,
   quantidade de chamados, diferença de consumo da conta, número de 429/5xx**.
   Não registrar cookies, tokens, URLs NFC de uso real ou dados de clientes.
8. Parar diante de 429/5xx persistente, isolamento incorreto, chamados
   desaparecidos, outbox atrasada, alterações inesperadas ou quota próxima de
   70%. Não desativar proteção para passar no teste.

**Critérios P0:** nenhum vazamento entre tenants, nenhum evento confirmado
perdido ao reconciliar o dashboard, revogação efetiva e nenhuma duplicação
incompatível com as regras de compartilhamento. Medir p95 HTTP real antes de
assumir SLA; não inferir do p95 SQLite local.

## 3. D1: consulta de capacidade de recuperação SEM restore

Cloudflare D1 Time Travel no Workers Free documenta janela de **7 dias**
para bancos no backend atual; o backend legado pode não ter essa função.
É necessário verificar o tipo da base com comandos **somente leitura**:

```sh
npx wrangler d1 info orquestra-homolog-db --config services/api/wrangler.homolog.toml
npx wrangler d1 time-travel info orquestra-homolog-db --config services/api/wrangler.homolog.toml
```

Executar apenas em sessão administrativa autorizada; **não** publicar
bookmarks, tokens ou dados de clientes. Em hipótese alguma substituir
`info` por `restore`. O comando `time-travel restore` sobrescreve a base
**no lugar** e interrompe consultas; não é teste seguro na base ativa.
A restauração D1 em outra base não está incluída nesta etapa e exigirá
aprovação explícita, fonte de dados fictícia e definição de isolamento.
O procedimento atual de **SQLite local restaurado** continua aprovado apenas
para o ambiente descartável do CI; não prova RPO/RTO remoto.

## 4. Rollback Worker — procedimento, não execução

1. Selecionar o commit de homologação anterior com CI e deploy confirmados.
2. Auditar compatibilidade entre migrations aditivas e a versão antiga do Worker.
3. Criar PR de revert **somente para `chore/homolog-cloudflare`**, executar
   TypeScript, segurança, carga local, outbox/Hub e validação de Free-first.
4. Com autorização e janela definida, implantar o revert e repetir os cinco
   GETs somente leitura + teste de sessão e fila. Nenhum rollback é automático.
5. Em incidentes de D1, isolar operações de escrita; **não** restaurar banco
   ativo sem decisão expressa de perda de dados aceitável e procedimento técnico.

## 5. Estado de liberação

- **Aprovado por CI:** simulações 4.2-D locais de banco e componentes,
  testes de segurança existentes, inspeção estática.
- **Smoke remoto GET-only:** pendente até step pós-deploy finalizar.
- **Dois restaurantes / WebSocket real autenticado:** pendente até ensaio
  controlado com contas fictícias.
- **D1 remoto Time Travel info:** pendente até executar comandos read-only.
- **D1 restore em banco isolado e rollback Worker ao vivo:** não executados.
- **P0 produção/LGPD comercial:** não aprovado nesta etapa.

Consultar `docs/ETAPA_4_2_D_RESILIENCIA_GATES_LANCAMENTO.md`.
