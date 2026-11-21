# ORQUESTRA — Etapa 4.1-C | Autenticação, MFA, sessões e proteção contra abuso

**Data:** 21/11/2026. **Alvo:** `chore/homolog-cloudflare`, com `main`/produção preservados. Proteger contas operacionais e a administração sem contratar recursos adicionais do GitHub.

## Inventário verificado no código

| Superfície | Controle implementado | Regressão |
|---|---|---|
| Operador | Login com senha PBKDF2-SHA256/100.000 iterações (limite Workers), até 3 sessões simultâneas, validade de 24h, logout e revogação por dispositivo | `crypto.test.ts`, `concurrency_critical_test.py`, `pacote2_seguranca_test.py`, `security41c_auth_http.test.ts` |
| Admin TOORU | Login por senha, sessão pré-MFA de 10 min, TOTP ou recuperação, MFA exigido nas rotas de gestão, sessão autenticada de até 8h | `security41_http_ws.test.ts`, `security41c_auth_http.test.ts`, `security41c_auth_sql_test.py` |
| Códigos de recuperação | Tokens aleatórios de alta entropia, SHA-256, uso único vinculado à sessão que consumiu, substituição após TOTP válido | `crypto.test.ts`, `security41c_auth_sql_test.py` |
| MFA TOTP | Controle monotônico `totp_last_step` para evitar reutilização do mesmo código em múltiplas sessões | `crypto.test.ts`, `security41c_auth_sql_test.py` |
| HTTP | POST/PATCH/PUT/DELETE verificam `Origin`; cookies `HttpOnly`, `SameSite=Lax` e `Secure` fora de desenvolvimento; JSON `no-store`, `nosniff` e `no-referrer` | `security41_http_ws.test.ts`, `security41c_auth_http.test.ts` |
| NFC | Sessões de clientes por tag/mesa/ocupação, revogação após conta e bloqueio de tag inativa; POST com idempotência | `tenant_isolation_test.py`, `etapa38d_cross_feature_test.py` |
| WebSocket | Origem e sessão validadas no upgrade; tenant derivado do login; revogação confirmada antes de transmitir eventos | `hub.test.ts`, `security41_http_ws.test.ts` |

## Melhoria aplicada — cabeçalho IP não verificado

**Problema:** `X-Forwarded-For` era usado como fallback para identificar o IP quando `CF-Connecting-IP` estivesse ausente. Esse cabeçalho pode ser escolhido por quem envia a requisição, permitindo variar o identificador dos limites de login.

**Correção:** apenas `CF-Connecting-IP` (informado pela borda da Cloudflare) é usado. Na ausência dele, o backend utiliza `unknown`, ou seja, uma única cota conservadora em vez de confiar em um IP que possa ser forjado. Esse comportamento pode compartilhar a mesma cota entre clientes sem cabeçalho Cloudflare (por exemplo no desenvolvimento local), decisão consciente de falhar de forma conservadora.

**Limite do controle:** esta regra depende da infraestrutura Cloudflare estabelecer corretamente o cabeçalho `CF-Connecting-IP` nas requisições reais. Não autentica cabeçalhos manualmente em um proxy não confiável nem substitui proteção na borda contra ataques distribuídos.

## Limites verificados em código

| Operação | Cota |
|---|---|
| Login restaurante | 8 tentativas a cada 15 min por IP verificado + slug |
| Login Admin TOORU | 6 tentativas a cada 15 min por IP verificado + e-mail |
| Verificação MFA | 8 tentativas a cada 15 min por conta Admin |
| Rotação códigos MFA | 5 tentativas a cada 15 min por conta Admin |
| Alteração senha operador | 5 tentativas a cada 15 min por restaurante + IP |
| Abertura da tag NFC | 24 tentativas/min na borda; fallback persistente no D1 |
| Solicitações de cliente | 12 tentativas/min na borda; fallback persistente no D1 |
| Edição link de avaliação Google | 20 alterações/min por sessão operacional |
| Edição contato TOORU | 12 alterações/min por sessão Admin |

O contador persistente do D1 usa `UPSERT` por janela e identificador SHA-256. O rate limiting nativo da Cloudflare é aproximado por localidade; logins e MFA dependem do D1 persistente.

## Testes novos e validação

- `security41c_auth_http.test.ts`: utiliza o método HTTP do Worker compilado em processo Node com D1 simulado. Exercita cabeçalhos IP falsos, limites 8/6/8, autenticação de login com hash real, atributos de cookies, erro genérico, bloqueio da nona tentativa, logout e rejeição do token revogado.
- `security41c_auth_sql_test.py`: executa os comandos SQL reais de rate limit, anti-replay TOTP e uso único de recuperação sobre **todas** as migrações oficiais em SQLite descartável; não acessa D1 remoto.
- Todos os demais testes, checagem TypeScript, dependências de produção e build permanecem no CI.

**Aceite técnico:** registrar aprovado somente após a execução verde final do CI na branch e após integração/deploy de homologação. Os testes novos não utilizam senhas, e-mails ou segredos reais.

## Pendências de segurança antes de produção

- **4.1-B runtime:** a verificação visual de separação entre os portais foi relatada como funcional pelo proprietário, mas ataques autenticados cruzados contra endpoints reais e WebSocket de conexão real continuam pendentes.
- **4.1-C infraestrutura:** revisar operacionalmente Cloudflare Access, política de TLS, WAF, cabeçalhos reais e gerenciamento/rotação de segredos, sem divulgar valores. Confirmar `CF-Connecting-IP` atribuída pela borda e ausência de proxies inseguros.
- **4.1-D LGPD:** retenção e descarte, direitos dos titulares, bases legais, contratos e processos de incidentes aguardam validação.
- Proteção de merges exigindo plano pago permanece adiada por decisão do proprietário. Nenhum merge em `main` ou ativação comercial sem aprovação explícita.

**Escopo desta entrega:** uma correção conservadora no cálculo do identificador IP para limites, novos testes e documentação. Nada altera solicitações, mesas, NFC, valores de senha, banco de dados ou contratos de avaliação Google.
