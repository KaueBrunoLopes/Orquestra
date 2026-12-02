# Vértice — Etapa 1 do pré-lançamento | Auditoria de segurança em homologação

**Início:** 21/11/2026 (horário de Brasília). **Alvo exclusivo:** `orquestra-homolog.kauenegeko.workers.dev`, branch `chore/homolog-cloudflare`, repositório privado `KaueBrunoLopes/Orquestra`.

**Política da fase:** escopo funcional congelado; somente inspeção, testes defensivos, documentação e correção de bloqueios para lançamento. `main`, produção, cadastros reais, secrets e políticas Access/WAF não devem ser alterados sem revisão e autorização específica. `releaseApproved=false`.

## 1. Evidências confirmadas no ponto de partida

- Código da homologação na revisão `c85cb738c213347de81caab7cadb774e6e14753d`; `main` separada, revisão `18ff4f05b5b28ea14ccecc4ffbfeb71f158d86f6`. Comparação de revisões **não comprova** proteção contra push não autorizado.
- [Deploy homologação #44975059577](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/44975059577): validação e publicação passaram, incluindo smoke remoto sem credenciais e testes automatizados de autenticação, HTTP/WS, MFA, dois restaurantes, pedidos rápidos, D1, privacidade e interface.
- R00 smoke remoto: `PASS`; a sondagem não autenticada é curta e não prova autorização interna de operadores nem revogação WS remota.
- R03: Time Travel D1 disponível por API read-only. **Não houve restauração remota.**
- R05 no último deploy: Workers requests 0,8%, D1 rows read 1,6%, D1 rows written 1,6% da referência Free da conta/dia UTC — números transitórios; não garantem capacidade futura, SLA ou métricas por restaurante.
- R06 no último deploy: Access `APP_NOT_CONFIRMED`; WAF da conta `UNKNOWN`; autorização interna, políticas da zona e MFA remoto **não comprovados**. Não afirmar ausência de proteção a partir de permissão insuficiente.
- GitHub Branch Protection para `main` e `chore/homolog-cloudflare`: endpoint administrativo retornou **403 Resource not accessible by integration**. Consulta de Rulesets retornou **403 com aviso de plano**. Não declarar branch protegida ou totalmente desprotegida apenas com esses resultados; revisão de permissões/conta é pendência do proprietário.

## 2. Auditoria remota adicional de segurança — execução única

O PR que introduz `scripts/security_audit41_readonly.mjs` e `.github/workflows/security-audit-homolog-readonly.yml` permite executar uma única varredura defensiva read-only no merge com título específico. O workflow:
- Roda **somente** na branch de homologação, com conta do GitHub/Cloudflare já existente e repositório exato;
- Consulta por **GET** verificação de status do token, *nomes* de 3 secrets necessários ao Worker, apps e políticas de Access quando inequívocos, rulesets do nível da conta;
- Nunca imprime valores de secrets, token, conta, IDs de apps, política completa, cadastro de restaurante/cliente, cookies ou dados pessoais;
- Não altera nem cria Worker, D1, regras, Access, WAF, secrets, contas, tokens ou serviços pagos;
- Retorna `NOT_VERIFIED` quando o token não puder ler algo. Presença de segredo não confirma valor, e presença de ruleset não comprova proteção efetiva.

**Atenção técnica crítica:** Cloudflare documenta que Access aplicado diretamente ao Worker em nível de Worker **pode causar HTTP 403 em WebSockets**. O Vértice utiliza WebSockets; antes de configurar Access, revisar proteção por hostname/paths e sua compatibilidade com `/api/v1/restaurant/stream`. Não aplicar Access indiscriminadamente ao Worker nem bloquear as rotas públicas de NFC.

Fontes oficiais:
- https://developers.cloudflare.com/workers/configuration/cloudflare-access/
- https://developers.cloudflare.com/workers/configuration/routing/workers-dev/
- https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/secrets/methods/list/
- https://developers.cloudflare.com/api/resources/rulesets/methods/list/

## 3. Matriz de segurança pré-produção

| Controle | Evidência atual | Próxima condição para aprovação |
| --- | --- | --- |
| Código Worker: cookie, origem, sessões e MFA | Testes automatizados e smoke GET aprovados | Verificar com sessões remotas autenticadas e expirada/revogada |
| Isolamento HTTP multi-restaurante | Código compilado + fixtures/CI | Provar no Cloudflare remoto com dois restaurantes fictícios e contas válidas |
| WebSocket DO: autenticação e revogação | Testes sintéticos de Hub/outbox | Testar conexão, perda de rede, reconexão e revogação reais |
| Cloudflare Access | `APP_NOT_CONFIRMED` no último deploy | Inspecionar app exato, host/path, prioridades, políticas e MFA sem prejudicar WebSocket/NFC |
| WAF/limites | `UNKNOWN` na API de rulesets da conta | Verificar proteção aplicável ao host efetivo e futura zona/domínio de produção |
| Secrets/criptografia | Coleta NFC testada pelo responsável, secrets provisionados anteriormente | Confirmar presença por nome; revisar permissão, recuperação segura da chave e rotação sem expor valores |
| GitHub: proteção da `main` | Endpoint de proteção sem permissão; rulesets não demonstrados no plano atual | Revisão de acesso, políticas de aprovação, limitação de push, ambiente e deploy de produção |
| Retenção, backup e incidentes | LGPD aprovada por declaração do responsável | Revisar contratos, backup externo criptografado e restauração isolada |
| Gate final de segurança | `false` | Evidências remotas e revisão humana; sem aprovar automaticamente |

## 4. Resultado da Etapa 1

**Não publicar em produção enquanto R06, autenticação/WS remoto e proteção operacional do repositório estiverem inconclusivos.**

A auditoria remota é **leitura**. Conclusões baseadas em respostas reais precisam estar no log do GitHub Actions e no comentário do PR de auditoria; nunca converter desconhecimento (`UNKNOWN`) em aprovado. O manifesto `ops/launch-evidence42d.json` permanece com os gates de segurança `approved:false` e `releaseApproved:false`, mesmo que a nova varredura consiga listar metadados.

**Próxima decisão operacional:** após o resultado read-only, configurar/revisar controles de Access/WAF e a estratégia de domínio definitivo em uma etapa separada, com ensaio de compatibilidade WebSocket, antes de alterar qualquer regra.

## 5. Resultado efetivo da auditoria remota — GitHub Actions #44977358209

**Execução:** [auditoria somente leitura — run #44977358209](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/44977358209). O job foi **aprovado tecnicamente**, incluindo os testes de restrição de URLs, status HTTP, sanitização, regras de alvo e ausência de comandos mutantes. Isso significa que a auditoria executou, **não** que todos os controles de segurança foram aprovados. Prova rastreável também no [comentário de evidências do PR #99](https://github.com/KaueBrunoLopes/Orquestra/pull/99#issuecomment-7073083389).

| Verificação remota | Resultado | Interpretação correta |
| --- | --- | --- |
| Token da API Cloudflare | `ACTIVE_METADATA_ONLY` | Token respondeu como ativo; privilégios e expiração/rotação ainda exigem revisão |
| `ADMIN_ENCRYPTION_KEY` | Nome presente | Valor, formato, custódia e política de recuperação não avaliados |
| `CUSTOMER_DATA_KEY` | Nome presente | Não comprova cópia independente ou capacidade de recuperar dados após perder a chave |
| `CUSTOMER_IDENTITY_LEGAL_APPROVED` | Nome presente | Não comprova isoladamente o conteúdo/valor do segredo |
| `STAFF_PIN_PEPPER` / `STAFF_MFA_ENCRYPTION_KEY` | Não conferidos nesta execução (incluídos na lista em 02/12/2026, candidato sem push) | Próxima execução confere só o nome; formato e custódia não avaliados |
| Cloudflare Access | `ACCESS_HOST_OR_PATH_NOT_CONFIRMED` / 0 apps do alvo confirmado | App exato e paths não comprovados no escopo lido. **Não** concluir que Access está desligado |
| Account WAF | `ACCOUNT_RULESETS_NOT_READABLE` | Sem permissão/evidência para declarar proteção real do WAF |
| Zona/domínio de produção | `NOT_VERIFIED_BY_API` | O host de homologação é `workers.dev`; o domínio definitivo exigirá revisão por zona |
| MFA remoto/roles | `NOT_VERIFIED_BY_API` | Exigem evidência autenticada e revisão de políticas |
| Branch Protection GitHub | `403 Resource not accessible by integration` | A ferramenta não pôde comprovar enforcement. Rulesets privados responderam 403 com aviso de plano |
| Decisão comercial | `BLOCKED_PENDING_EVIDENCE` | Gates técnicos de segurança continuam **PENDENTES** |

### Encaminhamento objetivo dos bloqueios

**Segurança de infraestrutura:** revisar com acesso de administrador (ou um token **somente leitura** com escopo adequado) as políticas Access do host/paths de /restaurante, /admin e APIs associadas; verificar WAF e limites do domínio definitivo, incluindo compatibilidade com a rota WebSocket e sem bloquear a experiência pública NFC.

**Segurança do repositório:** confirmar quem pode publicar em `main`, aprovações de PR e segregação de credenciais de produção; registrar limitações de rulesets da conta GitHub, se houver. Não presumir proteções ativas pelo fato de existir um workflow.

**Segredos:** registrar procedimento verificável de guarda/rotação/recuperação da chave de dados pessoais **sem copiar segredo para logs, ChatGPT ou repositório**. Em produção usar chave nova e custódia controlada; nunca copiar a chave descartável da homologação.

**Validação funcional de segurança:** teste HTTP/WS remoto com operadores fictícios, duas empresas, múltiplos dispositivos e sessão revogada, registrando apenas resultados e métricas sanitizadas. Testes sintéticos atuais não substituem essa comprovação.

**Gate:** `cloudflare_account_and_zone_security_review=false` e `access_mfa_secrets_and_waf_review=false` até evidências específicas. `releaseApproved=false`. Nenhuma regra, token, configuração da Cloudflare, `main` ou produção foi modificada nesta auditoria.
