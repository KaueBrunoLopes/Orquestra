# ORQUESTRA — Ativação segura das proteções de branches (21/11/2026)

**Status: BLOQUEADA POR PERMISSÃO/PLANO — NÃO ATIVADA.**

Este documento foi preparado em branch isolada e não autoriza merge, deploy, edição de D1 ou publicação. O primeiro restaurante real será ativado diretamente em produção após todos os critérios P0; não haverá piloto real.

## 1. Evidências concretas da revisão

- Repositório privado: `KaueBrunoLopes/Orquestra`.
- Referência preservada: `main` = `18ff4f05b5b28ea14ccecc4ffbfeb71f158d86f6`; `chore/homolog-cloudflare` = `06fad0b7248946e9483505ed13d7c038e7e423ba`. Confirmar novamente antes da configuração.
- A API de **Rulesets** do GitHub retornou **403** com a mensagem: `Upgrade to GitHub Pro or make this repository public to enable this feature.` **Não tornar o repositório público.**
- A leitura da proteção clássica da `main` retornou **403 — Resource not accessible by integration**. As regras existentes, se houver, NÃO puderam ser verificadas.
- O conector disponível para GitHub não expõe operações de criação/edição de **Rulesets / branch protection** nem de variáveis do Actions; suas ações de GitHub permitem PRs e arquivos, **não** a administração dessas proteções.
- A documentação oficial do GitHub exige plano compatível para branch protection em repositórios privados (Pro/Team/Enterprise; confirme conforme o proprietário).
- A flag `ORQUESTRA_HOMOLOG_DEPLOY_ENABLED` existe como condição no workflow de deploy, mas **seu valor real não pode ser consultado por esta conexão**.
- O PR #57 contém guardião read-only, testes e documentação, mas continua **draft**. Não está instalado na base protegida, então não é um controle efetivo de merge.
- O workflow proposto publica o job **Escopo imutavel e diff** para todos os PRs; a inspeção do diff de refatoração só executa quando o nome da branch começa em `refactor/`. **Nome de branch não prova o tipo de mudança**, portanto revisão humana e o CI principal continuam essenciais. Exigir esse check somente depois de sua primeira execução válida na branch-base.
- A job do CI existente se chama `quality` (workflow `Validacao`). Confirme o contexto exato de status na interface antes de cadastrá-lo como obrigatório; não inventar ou adivinhar nome de check.

Referências:
- https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches
- https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule
- https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository
- https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks

## 2. Pré-requisitos para habilitar efetivamente

1. **Plano privado compatível:** verificar em conta GitHub sem expor dados de cobrança. Se Rulesets continuar retornando "Upgrade", habilitar GitHub Pro (conta pessoal) ou Team/Enterprise (organização) se desejado. **Não converter o Orquestra para repositório público**.
2. **Acesso administrativo de um operador humano:** entrar em `https://github.com/KaueBrunoLopes/Orquestra/settings/branches` e/ou `.../settings/rules`; conferir proteção existente antes de editar. O conector da conversa não faz esse tipo de modificação.
3. **Revisor independente disponível:** o GitHub não aceita que o autor aprove o próprio PR. Uma regra de **1 aprovação** pode bloquear o projeto se houver somente uma pessoa com permissão de review. Convidar revisor de confiança ou definir processo organizacional adequado **antes** de exigir aprovação; não conceder bypass oculto para fingir proteção.
4. **Contextos reais dos checks:** confirmar que o CI do PR executou e mostra `quality` ou `Validacao / quality` na UI. Checks obrigatórios precisam existir e concluir com êxito; não configurar nomes hipotéticos.
5. **Proteção de deploy:** conferir no GitHub Settings → Secrets and variables → Actions → Variables se `ORQUESTRA_HOMOLOG_DEPLOY_ENABLED` está true/false; uma simples integração em homolog pode disparar deploy e migrações.

## 3. Ordem segura de ativação — sem disparar Cloudflare

**Não executar nenhum passo sem pré-requisitos 1–5 atendidos.**

A. **Congelar homologação antes de mesclar:** no GitHub Settings → Secrets and variables → Actions → Variables definir `ORQUESTRA_HOMOLOG_DEPLOY_ENABLED=false` (ou garantir que continue false), e confirmar no ambiente. Não alterar secrets e não desabilitar o CI. Registrar a situação anterior para restaurar posteriormente. **A mera criação de RuleSets/Branch Protection não requer push de código nem deploy.**

B. **Ativar regras primeiro**, pela UI de administrador, por branch separadamente:
- Branch `main`: exigir Pull Request; exigir **1 aprovação independente**; invalidar approvals antigos após novos commits; exigir resolução de conversas; exigir o check CI real `quality`; exigir branch atualizada, quando viável; bloquear push direto/force-push/exclusão; aplicar também a administradores se houver processo de recuperação validado; sem merge automático.
- Branch `chore/homolog-cloudflare`: mesmos requisitos (PR, 1 review independente, CI, bloqueio force-push/exclusão), sem permitir push direto, salvo exceção **explícita, minimizada e auditável** para emergência operacional; confirmar que o CI atual e as operações necessárias não ficarão impossibilitados. Não exija um check ainda inexistente.
- Em ambos: evitar adicionar checagens obrigatórias que não rodem para todos os PRs; jobs `skipped` podem ser aceitos de acordo com as regras do GitHub, logo não equivalem a uma validação executada.

C. **Verificar as regras sem merge:** abrir PR de teste de documentação em branch temporária; observar se GitHub bloqueia o merge sem review e sem CI aprovado; obter review independente (se disponível). Não executar merge desse teste apenas para conferir o botão.

D. **Ativar o guardião do PR #57, se aprovado pelo proprietário:** revisá-lo, marcar pronto somente após a janela de integração, aplicar 1 review independente e aguardar `Validacao / quality`. Com `ORQUESTRA_HOMOLOG_DEPLOY_ENABLED=false` comprovado, fazer merge em `chore/homolog-cloudflare` e confirmar que o job Cloudflare ficou **skipped**, que nenhum comando `wrangler d1 migrations apply` / `wrangler deploy` foi executado. O CI comum deve continuar passando.

E. **Somente então** executar um PR mínimo `refactor/*` para confirmar que o guardião executa `Escopo imutavel e diff`; conferir nomes reais de checks, opção de required status check e ausência de bypass por branch inadequada. **Não marcar o guardião obrigatório** enquanto não tiver um check executado com sucesso no GitHub e enquanto a cobertura para todos os PRs não estiver validada.

F. **Retomar deploy apenas mediante autorização específica:** depois de homologação validada e janela concluída, restaurar a variável de deploy para o valor adequado. Não publicar Worker ou aplicar migração por consequência indireta de um ajuste de segurança.

## 4. Critérios de aceitação de proteção

| ID | Verificação | Situação atual |
|---|---|---|
| BP-01 | Plano compatível, acesso administrativo e estado prévio das regras confirmado | **BLOQUEADO / NÃO VERIFICADO** |
| BP-02 | `main` requer PR, review independente e CI; bloqueia force-push/exclusão | **NÃO ATIVADO POR ESTA CONEXÃO** |
| BP-03 | `chore/homolog-cloudflare` requer PR, review independente e CI; bloqueia force-push/exclusão | **NÃO ATIVADO POR ESTA CONEXÃO** |
| BP-04 | Status check obrigatório reflete um check existente e não causa deadlock de revisão | **PENDENTE** |
| BP-05 | Valor da variável Cloudflare conhecido e freeze de deploy confirmado antes de merge | **NÃO VERIFICADO** |
| BP-06 | Guardião `refactor/*` foi integrado/ensaiado em PR separado com resultado real | **PENDENTE (PR #57 draft)** |
| BP-07 | Teste negativo provou bloqueio de merge sem revisão/checks | **PENDENTE** |
| BP-08 | Nenhum push, deploy, D1 ou produção foi afetado pelo ajuste de settings | **A VALIDAR NA INTERFACE** |

## 5. Dependências e próximos passos

- **Não confundir documentação com configuração efetiva.** O guardião em PR não equivale a Rulesets/Branch Protection.
- Matriz de regressão pronta em `docs/MATRIZ_REGRESSAO_PRE_PUBLICACAO_2026-11-21.md`. As 20 jornadas e os 10 gates foram mapeados; testes manuais/browser/Cloudflare continuam NÃO EXECUTADOS.
- **3.8-C (avaliação no Google)**: apenas iniciar implementação isolada e aprovada após BP-01 a BP-07 e congelamento/validação das regressões aplicáveis. A publicação oficial exige todos os P0 (G01–G10), sem piloto real.
- Caso não seja possível contratar um plano compatível ou disponibilizar um segundo revisor: **não criar falsa sensação de bloqueio obrigatório**. Continuar com PRs em rascunho, CI obrigatório por processo e revisão manual documentada; reconhecer explicitamente que o GitHub pode não impor essas regras no plano atual.

**Status:** procedimento pronto. Nenhuma proteção administrativa foi efetivamente ativada via conector; não efetuar merge/deploy neste estágio.
