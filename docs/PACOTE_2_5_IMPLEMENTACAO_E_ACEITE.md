# ORQUESTRA — Pacote 2.5 (robustez antes do Pacote 3)

**Escopo aprovado:** fortalecer segurança de entrada, instalação reproduzível e documentação de operação; preservar todas as jornadas existentes do Pacote 2.

## Entregas implementadas

| Entrega | O que foi alterado | Aceite automatizado |
|---|---|---|
| 2.5.A – Tamanho real de entrada | `services/api/src/body.ts` e integração com `readBody` do Worker: limita corpo JSON a 8 KiB reais, mesmo sem `Content-Length`; rejeita dados acima do limite com `413 PAYLOAD_TOO_LARGE` e JSON inválido / tipos não objeto com `400 INVALID_JSON` | `services/api/test/body.test.ts`: JSON normal e até 8192 bytes; 8193 bytes, streams segmentados sem cabeçalho, header mentiroso, UTF-8 e tipos inválidos |
| 2.5.B – Cadeia de dependências | `package-lock.json` com integridades e resoluções auditáveis para workspaces; alinhamento de `@cloudflare/workers-types` à exigência do Wrangler resolvido no lockfile | GitHub Actions: `npm ci`, `npm audit --omit=dev --audit-level=high`, `npm run typecheck`, `npm test`, testes SQLite, `npm run build -w apps/web` |
| 2.5.C – Pipeline | CI e workflow de publicação de homologação usam `npm ci`; o gate de auditoria de dependências de produção é obrigatório **antes** de build/deploy | Fluxo CI concluído com todos os passos em verde para o SHA final da feature |
| 2.5.D – Documentação | README revisado para refletir GitHub privado, homologação e etapas ainda pendentes; `docs/EFICIENCIA.md` atualizado para o heartbeat WebSocket real (20 s quando ativo) | Diferenças isoladas: documentação + instalação/testes e limite de corpo; sem redesign |

## Limites, efeitos e riscos residuais

- **Nenhuma** migration D1, alteração de credenciais, estado de restaurante, NFC, cookies, sessões ou domínio.
- Nenhuma mudança em tempo de atualização dos pedidos, códigos de chamadas, layout ou prioridades de atendimento.
- `npm audit --omit=dev` **não cobre** dependências de desenvolvimento. A triagem de dependências completas e de ações de terceiros deve continuar na preparação para produção; CI verde não elimina riscos em transitivas.
- O limite de bytes rejeita corpos volumosos independentemente de header; não deve alterar os objetos JSON válidos dentro de 8 KiB, inclusive login, MFA, restaurante e cliente.
- Lockfile fixa versões para instalação previsível; upgrades futuros devem atualizar manifesto + lockfile juntos e passar por PR.
- **Não implementados agora:** backups externos, restauração isolada, políticas WAF/Access e métricas reais de p95/D1/DO. Exigem credenciais Cloudflare/evidências de operação e devem ser auditados antes de um piloto real, sem tocar no banco ativo.
- **Não otimizar por suposição:** alterações em heartbeat 20 s, polling NFC 10 s, indexes D1 ou refatoração grande continuam na issue #27, condicionadas a medição e teste de escala.

## Validação de homologação (não invasiva)

- [ ] GitHub Actions CI completo aprovado no SHA final da branch.
- [ ] Diferença revisada, sem outras branches ou projetos afetados.
- [ ] PR squash apenas em `chore/homolog-cloudflare` após CI verde.
- [ ] Workflow de deploy registra sucesso e versão do Worker de homologação.
- [ ] Verificar resposta de `GET /api/v1/health` e renderização dos portais (não exige credenciais).
- [ ] Conferir manualmente as jornadas autenticadas do Pacote 2 com um restaurante fictício: dashboard, garçom/conta, alteração de senha e dispositivos; sem teste destrutivo em dados reais.
- [ ] Confirmar `main` inalterada; banco D1 de homologação permanece no schema atual.

**Histórico da avaliação:** [Issue #27](https://github.com/KaueBrunoLopes/Orquestra/issues/27) e [PR #26 (auditoria documental)](https://github.com/KaueBrunoLopes/Orquestra/pull/26).

**Critério de avanço para Pacote 3:** CI e deploy de homologação verdes + nenhum bloqueio nos fluxos principais. Backup/restore e WAF/observabilidade permanecem gates antes de produção.
