# ORQUESTRA — Protocolo de preservação antes do lançamento

**Decisão:** a auditoria iniciada pelo proprietário é **100% somente leitura**. Ela NÃO autoriza refatoração, merge, alteração de Cloudflare, D1 ou deploy. O primeiro restaurante real será ativado **diretamente em produção**, somente depois dos gates de liberação; não haverá piloto real.

**Referência de estabilidade verificada no início do protocolo:**
- Repositório: `KaueBrunoLopes/Orquestra`
- Homologação: `chore/homolog-cloudflare`, commit `06fad0b7248946e9483505ed13d7c038e7e423ba`
- `main`: commit `18ff4f05b5b28ea14ccecc4ffbfeb71f158d86f6`
- Estes commits são *marcos históricos*, não garantias de que a nuvem ou o banco estejam sincronizados. Reconfirmar HEAD, CI e versão remota antes de qualquer execução.

## Regras inegociáveis

1. **Durante a auditoria:** ler/inventariar, não alterar absolutamente nada nos repositórios ou ambientes auditados. Entregar achados, riscos, dependências e proposta por domínio.
2. **Antes de qualquer refatoração:** o proprietário aprova explicitamente cada pequeno pacote. Preservar a linha de base e a lista de testes que passam nela. Branch nova `refactor/<dominio>-<pacote>`, derivada da homologação corrente.
3. **Uma responsabilidade por PR:** evitar mudanças funcionais, visuais, de textos, de permissões, de banco, de deploy, de dependências ou de integrações. Nenhum merge automático, nenhuma alteração direta em `main`/produção.
4. **Provas:** comparar testes existentes e novos antes/depois; sempre executar typecheck, testes Node/SQLite, build, smoke de APIs, cenário NFC/mesa/garçom/conta/rápidos, multi-restaurante, sessão/MFA, WS/outbox e verificação visual aplicável. Não afirmar "100% seguro" sem evidência. A maioria dos testes de CI é estrutural/unidade: E2E/browser real e testes em Cloudflare ainda precisam de verificação própria.
5. **Travar em qualquer falha:** se houver diferença inesperada, não publicar; não maquiar testes, nem alterar os testes apenas para passar. Investigar e reverter o pacote em sua branch.
6. **Operação e restauração:** confirmar backup externo, restauração em D1 isolado, procedimentos de reversão e alertas antes de migrar o projeto para produção. Reverter código não reverte automaticamente dados e mudanças de esquema.
7. **Ambientes:** `TOORU_LP` e os demais repositórios são isolados. Não misturar um segundo projeto na mesma auditoria/refatoração sem novo escopo explícito.

## Controles automatizados propostos

- `scripts/refactor-guard.mjs` e `scripts/refactor-guard.test.mjs`: checam **somente o diff** de um PR de refatoração. A verificação não grava arquivos, acessa secrets, conecta ao D1 ou faz deploy.
- `.github/workflows/refactor-guard.yml`: para PRs `refactor/*` direcionados a `chore/homolog-cloudflare` ou `main`, executa o **script confiável da branch-base**, sem checkout/execução do código do PR e com token de leitura, evitando a execução de conteúdo não revisado.
- Falha fechada se a refatoração apontar para `main`, alterar migrações, infraestrutura/Cloudflare, workflows, dependências, assets públicos, arquivos `.env`, scripts administrativos e contratos de autenticação protegidos; ou excluir testes. Limite de 12 arquivos e 900 linhas de diff por PR para reduzir risco.
- O gate não demonstra equivalência de comportamento sozinho e **não substitui** CI `Validacao / quality`, revisão humana e aceite funcional.
- Códigos críticos que precisem de alteração intencional devem ser tratados como mudança de produto/segurança em **PR separado**, mediante nova aprovação; nunca contornar o gate renomeando o arquivo ou ocultando mudanças.
- O guardião só estará operacional **depois da aprovação e merge do PR de salvaguardas** na branch de homologação. Ele não deve ser integrado enquanto outra auditoria estiver produzindo mudanças inesperadas ou sem combinar um momento seguro de ativação. Atenção: merge em `chore/homolog-cloudflare` poderá disparar o workflow de deploy de homologação se `ORQUESTRA_HOMOLOG_DEPLOY_ENABLED=true`.

## Proteções do GitHub que exigem configuração do proprietário

**Ainda não verificadas ou alteradas automaticamente por este PR.**

Configurar GitHub Rulesets/Branch Protection em `main` e `chore/homolog-cloudflare`, conforme disponibilidade da conta:
- exigir PR, pelo menos uma revisão explícita e resolução de comentários;
- exigir `Validacao / quality` e, para PRs refactor, o resultado do guardião;
- bloquear force push, exclusão de branch e bypass sem autorização;
- impedir merge com checks falhos, sem merge automático e sem atualização manual direta na branch protegida;
- somente identidades autorizadas podem publicar Worker, migrar D1 ou manipular segredos;
- checar se o workflow de deploy da homologação continua exclusivamente associado à `chore/homolog-cloudflare` e se `main` não está apontando para o mesmo ambiente remoto.

**Não declarar estas proteções habilitadas até conferir os Rulesets no GitHub.**

## Condições para integrar uma refatoração

- [ ] Escopo aprovado por escrito (arquivos e responsabilidades).
- [ ] Commit base anotado e branch atualizada.
- [ ] Guardião aprovado; nenhuma alteração proibida.
- [ ] CI e build verdes, comparados à referência.
- [ ] Nenhuma alteração involuntária em interfaces, API pública, cookies, MFA, banco, domínio NFC, atendimento ou prioridade operacional.
- [ ] Quando aplicável, regressões visuais, mobile, acessibilidade e NFC com dispositivos reais verificadas.
- [ ] Revisor humano conferiu diff completo, imports, efeitos colaterais e segurança.
- [ ] Plano de revert preparado, sem migração destrutiva.
- [ ] Publicação autorizada em homologação, validada; produção protegida.
- [ ] Aprovado pelo proprietário para mesclar.

## Se houver divergência

1. Parar a refatoração e registrar o commit/PR.
2. Não mesclar, não migrar e não publicar.
3. Comparar com o comportamento de referência.
4. Corrigir em branch isolada ou reverter o PR.
5. Reexecutar testes e demonstrar correção.
6. Retomar somente após aceite expresso.

**Este protocolo não cria backup, não habilita rulesets e não representa liberação para produção.**
