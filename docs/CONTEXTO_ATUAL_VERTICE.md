# VÉRTICE — CONTEXTO OPERACIONAL VIVO / HANDOFF ENTRE CHATS

**Atualização:** 02/12/2026 (Brasil). **Última verificação efetiva do GitHub:** 02/12/2026 (somente repositório/PRs/CI, não estado local do Windows nem Cloudflare).  
**Produto:** Vértice, da TOORU Soluções Empresariais (antigo nome do produto: Orquestra). **Repositório privado:** `KaueBrunoLopes/Orquestra`.  
**Natureza deste documento:** ponto de entrada **operacional e mutável** para qualquer novo chat, desenvolvedor ou agente. **Não** é aprovação de implantação. Em conflitos, decisões de produto nos documentos congelados e evidências reais de GitHub/Cloudflare têm precedência. **Nunca declarar uma tarefa executada apenas por estar documentada.**

> **LEIA PRIMEIRO — STATUS EM UMA FRASE:** 41 decisões de produto + 3 complementos aprovados; código anterior e requisitos congelados; P0/P1, **fundação** do P2 e **login individual da equipe (P2-B)** desenvolvidos em branches; PRs #101–#104 abertos (o #104 é o backend P2-B, CI verde em 27/11/2026), sem merge em homolog/produção. O bloqueio antes das migrações remotas é **executar backup D1 homolog criptografado e comprovar restauração isolada**, preferencialmente via GitHub Actions (padrão Revendas), sem exigir BitLocker no Windows. **Workflow implementado em PR #105, ainda sem execução real comprovada**. Não avançar deploy/migration remota até concluir esse gate.

## AVANÇO AUTÔNOMO — MFA e P3 — 02/12/2026

- PR [#108](https://github.com/KaueBrunoLopes/Orquestra/pull/108) draft, `feat/vertice-p2-manager-mfa` sobre #107; SHA `badb85c1c69a960bceaff5ac1bcd76e6ef734b92`. Migration aditiva 0019, TOTP por sessão staff, segredo AES-GCM com AAD tenant/funcionário, chave separada `STAFF_MFA_ENCRYPTION_KEY` (32 bytes base64url), recuperação por 10 códigos aleatórios de uso único (digest), anti-replay transacional, revogação na troca de perfil e guarda de gestão gerencial. Cadastro inicial exige PIN/aparelho + sessão do portal do MESMO restaurante no aparelho; fator ativo não pode ser substituído pelo portal. UI em /equipe, sem storage. Teste Worker real sobre SQLite e Chromium com API simulada. CI geral [46905418370](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/46905418370) e navegador [46905418842](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/46905418842) success. Recuperação assistida quando perder todos os fatores, reforço da administração inicial de staff e testes remotos ainda pendentes; não habilitar módulo.
- PR [#106](https://github.com/KaueBrunoLopes/Orquestra/pull/106) permanece draft, retarget para #108; merge fast-forward-preservador de histórico na branch isolada `feat/vertice-p3-checks-domain` (commit 2f7cec80429ac9ab496229f382221831446d5c63, ambos os pais preservados; nenhuma alteração em homolog/main). Migration 0020, comanda por ocupação, rodadas e snapshots de itens imutáveis, configuração explícita de origem/aprovação. `domain/verticeOrderRepository.ts` grava lote atômico D1 com revalidação de sessão, tenant, permissões, origem, flags, cadeira, revisão e preço; replay persistente antes da versão, chave por tenant vinculada a autor/payload/ocupação, outbox sync.required. `routes/verticeOrderRoutes.ts`: contexto e criação de rodadas staff/NFC, CSRF separado e sem exposição de conta de terceiros. Proteção SQL impede encerrar ocupação com comanda aberta, até se módulo for desligado; BILL atualmente retorna 409 e rollback integral quando tenta liberar comanda, não é fluxo final P6. Expurgo preserva ocupações vinculadas a histórico financeiro; nenhuma mudança de retenção de dados pessoais. Catálogo público informa revisão.
- SHA P3 `864da35b25f7ad626f3025ddcb9aab099b1e5b1a`: CI push [46906761324](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/46906761324) e PR [46906777114](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/46906777114) jobs success. Teste Worker/SQLite em `services/api/test/vertice_p3_orders_http.test.ts` cobre OFF, CSRF, dois tenants, preços, reenvio, corrida, NFC coletivo, pendência, FK e rollback BILL. Sem D1 remoto. Pendentes: UI staff/NFC, configuração gerencial, aprovação/cancelamento/transferências, KDS e fechamento P6 completo. Não liberar orders; manter desligado.
- Próximo incremento executável: interfaces e configuração de pedidos, aprovação/cancelamento e transferência auditada. P2-UX ainda bloqueado pela cota do Figma. Backup real ainda não comprovado; os secrets indicados abaixo e ação de disparo permanecem necessários para homologar. Não solicitar chave MFA até momento de homologação, junto do pepper. Nenhum deploy, migração remota ou contratação.

## SEGURANÇA PADRÃO REVENDAS — 02/12/2026 (diretriz permanente)

- Responsável determinou manter as proteções existentes e alinhar estrutura, lógica e novos módulos ao padrão de segurança do Revendas. Referência obrigatória: [VERTICE_PADRAO_SEGURANCA_REVENDAS.md](VERTICE_PADRAO_SEGURANCA_REVENDAS.md), commit 4170d9975737a7e7fdb1ffa038096ed503ddd314. Não compartilhar credenciais, bancos ou ambientes; decisões congeladas do Vértice permanecem.
- **PR [#107](https://github.com/KaueBrunoLopes/Orquestra/pull/107)** (draft, branch `security/vertice-revendas-baseline`, SHA `9e11db32e0ae005e79aff716817486aa97bd3e86`): módulo `auth/requestSecurity.ts` com CSRF vinculado à sessão e separado por escopo (portal/equipe); validação de Origin e Fetch Metadata; token em memória no frontend; anti-framing das respostas JSON; testes negativos de CSRF e isolamento. Mantém cookies, tempos de sessão, NFC, WS, regras de negócio e limites existentes; nenhum schema, secret ou ambiente alterado.
- CI geral [46903970989](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/46903970989) e Chromium [46903970560](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/46903970560) **success** no SHA acima. Testes locais/simulados, não validação remota. PR aberto, sem merge/deploy.
- P3 PR #106: CI [46902941252](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/46902941252) success no SHA 50c8d96db0bed770a1acf58c11e3a768d2048c7d. Ainda apenas regras puras. Antes de integrar P3+, incorporar os guardas de segurança aprovados.
- Próximo incremento: MFA individual gerencial (TOTP cifrado, anti-replay, recuperação auditada), extensão incremental de CSRF para catálogo e demais rotas autenticadas, verificação de cabeçalhos HTML/WS e regressão. Não declarar paridade integral ainda. Backup D1 real e restore continuam bloqueados por configuração segura; P2-UX continua com limite Figma. Nada remoto aplicado.

## AVANÇO P2-B — 02/12/2026 (prevalece sobre registros anteriores)

- PR #105: CI específico 46901445794 e validação geral 46901445355 **success**. Nenhum backup real/restore remoto executado. Mantidos os dois secrets e o disparo autorizado indicados abaixo; não repetir a implementação.
- PR #104: interfaces `apps/web/src/restaurante/VerticeStaff.tsx` e integração na navegação do restaurante somente quando `modules.staff===true`, além da rota independente `/equipe`. Cadastro, edição por revisão, desativação/reativação, redefinição de PIN, pareamento e revogação de aparelhos, roster, login PIN, encerramento de turno. PIN/código não persistidos em storage; erros do servidor visíveis. Nenhuma alteração de API, banco, NFC, WS ou regras de permissão. A administração inicial continua usando a autenticação legada do portal conforme backend P2-B existente; não equivale a aprovação de habilitar staff.
- Teste Chromium com API simulada criado em `scripts/vertice_staff_ui.e2e.mjs`; workflow `.github/workflows/vertice-staff-ui.yml` (Playwright 1.65.1 do Revendas, instalação apenas no runner de teste, sem alterar lockfile). Head funcional `188485c3b45394b5d32e7d7a19e3870aa9281783`; CI geral [46902345198](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/46902345198) e Chromium [46902345295](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/46902345295) **success** no SHA bb227d0a7e7b8620ac673fb01fc6cd2443369a2d. Não é E2E real com D1/Worker. MFA individual, interfaces de permissões/cadeiras e testes de gestão ainda pendentes; staff continua OFF. Nenhum merge/deploy/migração.
- P2-UX: contexto Figma do frame 5094:11688 retornou apenas metadados hierárquicos, sem captura visual. Solicitação de captura bloqueada pelo limite Starter do MCP Figma. Nenhuma alteração visual aplicada nem upgrade contratado. Não substituir referência aprovada.
- P3: PR [#106](https://github.com/KaueBrunoLopes/Orquestra/pull/106) draft, branch `feat/vertice-p3-checks-domain`, SHA `50c8d96db0bed770a1acf58c11e3a768d2048c7d`. Regras puras de rodada em `services/api/src/domain/verticeOrders.ts`: preço do catálogo congelado, NFC coletivo, aprovação, tenant, origem, versão, cadeira, ocupação, formato canônico para chave idempotente; cinco testes em `services/api/test/vertice_p3_orders.test.ts`. CI 46902941252 enfileirado na última verificação. Não há persistência/idempotência transacional, API, transferência, migration ou interface P3 ainda.
- Próximos passos: concluir MFA individual fail-closed, validar CI #106 e avançar persistência/API de P3; retomar P2-UX quando referência visual estiver acessível. Manter documentação viva; primeira ação do proprietário continua exclusivamente a configuração segura do backup real.

## AVANÇO OPERACIONAL — 02/12/2026 14:20 UTC (prevalece sobre status anteriores)

- Releitura do contexto, documento-mestre e plano P0–P7/P2-UX; padrão de backup e design do Revendas consultado diretamente. PRs #101–104 seguem abertos, não mesclados; CI nos heads verificados: #101 run 45423191130, #102 45426075197, #103 45844091660, #104 46900724390, todos success. Head P2-B pré-atualização: ae97056ed14244c005720613acea1f8c6b573548. main e ambos snapshots conferidos intactos; homolog fc07f94b53234aa65406d5552fb7f45370431aed.
- **Backup Actions implementado em branch isolada (ainda não comprovado em execução):** PR [#105](https://github.com/KaueBrunoLopes/Orquestra/pull/105), draft, branch `ops/vertice-d1-backup-actions`, SHA `94aee1b95a49ebb9d0f84fa43003e1ee62892dca`. Arquivos: `.github/workflows/vertice-backup-homolog.yml`, `scripts/vertice_backup_actions.sh`, `scripts/vertice_verify_d1_backup.py`. GPG AES256, SHA256, restauração SQLite em diretório temporário, integrity_check/FK, 15 migrations exatas do baseline, tabelas essenciais, teste sintético sem credenciais, retenção de 90 dias. CI específico do backup **success**, run [46901445794](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/46901445794), com dados sintéticos; validação geral run 46901445355 ainda em andamento na última consulta. Backup real não executado. A automação usa runner descartável; SQL em claro temporário existe durante exportação e restore, não é artefato. Não é backup de R2, secrets ou estado integral Cloudflare.
- **Intervenção necessária somente para backup real:** configurar secrets do repositório `VERTICE_HOMOLOG_BACKUP_API_TOKEN` (Cloudflare D1, menor escopo disponível, conta homolog) e `VERTICE_HOMOLOG_BACKUP_PASSPHRASE` (frase aleatória forte, 32+ caracteres, cópia em cofre independente). Usa `CLOUDFLARE_ACCOUNT_ID` já referenciado pelo deploy; confirmar configuração. Depois do CI verde e em janela segura, proprietário aplica label `vertice-backup-homolog` ao PR #105. Não enviar segredos por chat. Conferir run/artefato e guardar cópia cifrada fora do GitHub; não alterar gates até evidência real. Não há agendamento ativo nem autorização de produção.
- Próximos itens de código: P2-B telas/MFA e P2-UX isolado, depois P3–P7; continuam pendentes. Não executar migração remota, merge em homolog/main, ativação de módulo ou deploy. Próxima revisão deve confirmar CI geral de #105, execução real autorizada e evidência de recuperação.

## PASSAGEM PARA NOVO CHAT — 02/12/2026

**Atalho copiável:** [PROMPT_NOVA_CONVERSA_VERTICE.md](./PROMPT_NOVA_CONVERSA_VERTICE.md).  
**Leitura obrigatória do próximo agente:** este contexto vivo, [decisões aprovadas](./VERTICE_DOCUMENTO_MESTRE_APROVADO_2026-11-24.md), [plano P0–P7 + P2-UX](./VERTICE_OPERACAO_INTEGRADA_ESPECIFICACAO_TECNICA_PLANO.md) e confirmação **atual** do GitHub. Não adotar passagens históricas com status anterior a esta atualização como tarefas pendentes.

**Estado conferido no GitHub nesta passagem:** PRs **#101–#104 abertos**; P0/P1 e backend P2/P2-B implementados em branches, **sem merge na homologação**; `main` SHA `18ff4f05b5b28ea14ccecc4ffbfeb71f158d86f6`, `chore/homolog-cloudflare` SHA `fc07f94b53234aa65406d5552fb7f45370431aed`, snapshots preservados. CI do último commit documental pré-handoff (`809a804b108e50ce742008c80c48837c6f7d6747`) passou, mas CI **não comprova publicação**. Os novos commits desta passagem também são exclusivamente documentais; verificar CI e SHAs novamente antes de qualquer integração.

**Prioridade técnica atual:** (1) implementar workflow específico Vértice de backup D1 com criptografia e restauração isolada no GitHub Actions (padrão Revendas; **BitLocker não é pré-requisito**); (2) concluir telas P2-B/MFA; (3) trilha **P2-UX** para redesign **exclusivamente visual do painel do restaurante**, inspirado no Figma Blue Gray do Revendas, em PR separado, sem alterar qualquer solicitação, notificação, API, banco, WebSocket ou NFC; (4) P3 comandas, P4 KDS, P5 impressão manual, P6 financeiro e BILL seguro, P7 testes reais. As trilhas de código/UI podem avançar em paralelo; migrações remotas ficam bloqueadas até backup+restore reais confirmados.

**Fronteira:** nenhum backup automatizado novo, redesign P2-UX ou migração P0–P2-B remota foi executado nesta atualização. Não pressupor que a equipe tenha concluído o BitLocker no Windows. Não pedir chave de recuperação, token ou segredo em mensagens. Proprietário aprova intervenções em Cloudflare/produção e despesas; o agente conduz documentação/código/testes acessíveis.

## ATUALIZAÇÃO EXECUTIVA — 02/12/2026 (prevalece sobre datas históricas abaixo)

- **PR #104 confirmado aberto/draft:** `feat/vertice-p2-login-staff`, SHA funcional verificado `938c853f5ddf428eb86e96f3087613f5543426f5`, CI Linux **success** na run `45970745753` (27/11). Backend P2-B tem login PIN por aparelho pareado, revogação, bloqueio e recuperação, migration aditiva `0018_vertice_staff_auth.sql`. **Ainda faltam telas e MFA individual da gerência; staff OFF**.
- **PRs #101, #102, #103 também abertos, sem merge**. `main` continua `18ff4f05b5b28ea14ccecc4ffbfeb71f158d86f6`; `chore/homolog-cloudflare` continua `fc07f94b53234aa65406d5552fb7f45370431aed`. Snapshots intactos. Nenhum P0–P2-B foi implantado remotamente.
- **Gate:** `ops/launch-evidence42d.json` na homolog indica `releaseApproved=false`; testes de recuperação D1 em base isolada e checagens remotas de segurança continuam sem aprovação. **Não foi obtida nesta conversa evidência de backup criptografado externo nem de BitLocker 100%/Proteção Ativada**; último resultado enviado foi 11,8% / Proteção Desativada, anterior à possível conclusão.
- **Próxima ação (substituída pela diretriz de aceleração):** desenvolver workflow seguro de backup D1 criptografado em GitHub Actions, confirmar secret/token apenas por configuração segura e executar restore isolado com evidência. `manage-bde` passa a ser opcional para quem escolher backup local. Nunca restaurar a base ativa.
- **Paralelo seguro de engenharia (sem deploy):** completar telas do P2-B e MFA gerencial, testes e CI; validar decisão de usar login compartilhado do restaurante como administrador inicial de funcionários/aparelhos; depois P3 comandas, P4 KDS, P5 impressão manual, P6 conta/fechamento, P7 validação. Não pedir segredos em chat; `STAFF_PIN_PEPPER` somente por configuração segura quando for necessário homologar.
- **Regra de status:** `sucesso CI` não significa `publicado`, `homologado remotamente` nem `liberado para clientes`. Documentação atualizada neste commit; novo SHA de branch é **somente documental**.

## DIRETRIZ DE CONTINUIDADE — 02/12/2026: adotar a estratégia de entrega do Revendas

**Decisão do responsável:** acelerar a implantação do Vértice aproveitando **a forma de construção e publicação**, não transplantando código/banco/credenciais do repositório `KaueBrunoLopes/orquestrador_revenda_geladeiras`. O objetivo é reduzir exigências manuais sem remover testes críticos ou comprometer dados. Análise realizada comparando `main` do Revendas e a branch `feat/vertice-p2-login-staff` do Vértice (02/12/2026).

**Resultado comparativo verificado:**
- **Revendas:** `docs/00-ESTADO-ATUAL.md` como estado vivo; `CLAUDE.md` na raiz; backend organizado em `auth/`, `domain/`, `routes/`; regras puras em `packages/shared/`; GitHub CI com Node/Python/Playwright; workflows específicos para backup D1/R2 criptografado, restauração SQLite isolada, upload privado de artefato com retenção de 90 dias, migração controlada, deploy e smoke. Produção publicada, mas teve incidente relevante de dessincronia de placas/pontos corrigido no PR #21: **velocidade não garante ausência de falhas**.
- **Vértice:** stack semelhante de Workers/D1/React, com Durable Objects/WebSockets e operação de restaurante mais sensível (concorrência, comanda, fechamento financeiro). Um arquivo `services/api/src/index.ts` já concentra mais de 100 mil caracteres, CI tem muitos testes mas falta cobertura Playwright/E2E comparável e backup real em GitHub Actions. PRs empilhados #101–104 têm CI verde e não estão implantados. `main` e homolog seguem preservadas.

**Mudanças na abordagem aprovada em princípio; implementação e testes ainda PENDENTES:**
1. **Eliminar o BitLocker como pré-requisito obrigatório** adotando backup remoto no **GitHub Actions** com runner temporário, tokens restritos, `wrangler d1 export` do **D1 homolog certo**, cifragem antes do upload, restauração em SQLite isolado, `integrity_check`/FK, manifesto de versão/schema/hash, retenção configurada e chave sob custódia segura. **O GitHub Actions também gera SQL temporário em claro no runner**: minimizar exposição, impedir logs/artifacts abertos e remover temporário. GitHub artifact privado com 90 dias é cópia independente da Cloudflare, **mas não é arquivo permanente**: planejar cofre externo/download e retenção maior antes de produção. BitLocker permanece opção de proteção local, não requisito universal.
2. **Não implantar migration 0016–0018 remotamente até o novo backup real ter sido concluído e restaurado em isolamento com evidência.** Não confundir teste local sintético com export real. A mudança elimina apenas a exigência do disco Windows, **não** o gate de recuperação D1.
3. Reusar **padrões** do Revendas: `CLAUDE.md` curto apontando para este contexto, estado atual único e objetivo; `auth/`, `domain/`, `routes/` criados progressivamente; `packages/shared/` quando necessário; Node/Python + Playwright E2E; workflow de deploy protegido com pré-flight, backup antes de migração, validação de schema, smoke no Worker remoto e rollback de código compatível. **Não fazer refatoração total agora**, manter NFC/DO/WS e endpoints legados.
4. **Menos burocracia sequencial:** continuar desenvolvimento, telas, integração e testes em branches **em paralelo** à configuração do backup. Interação do proprietário **só** para permissões de GitHub/Cloudflare, custódia de senha e aprovação de deploy/custo; não exigir terminal local para rotina automatizável. Fechar uma funcionalidade completa por vez (API, interface, testes, smoke) e depois integrar por PR de homologação controlado. Não reaplicar scripts de outros projetos ou segredos compartilhados.
5. **Ordem operacional ajustada:** (a) workflow de backup/restore Vértice com credenciais isoladas; (b) finalizar UI P2-B e MFA individual; (c) integrar P0–P2 em homolog com migrações validadas e módulos OFF; (d) P3 comandas → P4 KDS → P5 impressão manual → P6 financeiro/BILL seguro → P7 E2E/piloto; (e) produção somente após gates e autorização expressa. Em paralelo, desenvolver P3 sem aguardar o backup, **mas não aplicar D1 remoto**.
6. **Preservar** os snapshots canônicos de 24/11 e separar estados: código pronto, CI verde, backup real, implantado homolog, teste remoto aprovado, produção. Refatorações devem ser incrementais e acompanhadas por testes de regressão de sessão NFC, DO/WS, isolamento e `BILL`.

**Importante:** esta diretriz de projeto é documental; o novo pipeline de backup e o novo fluxo de deploy **ainda não foram implementados nem executados no Vértice**. Não declarar backup confirmado, merge, migração remota ou deploy por causa deste texto. A orientação antiga que estabelece BitLocker como etapa obrigatória é **substituída** por esta diretriz; instruções históricas e runbooks de export local continuam válidos como alternativa opcional sob proteção de disco. A próxima execução deve começar criando e testando o workflow de backup em branch isolada, com revisão de permissões e limites de retenção, sem tocar os dados remotos até configuração autorizada.

## ETAPA ADICIONADA AO PLANEJAMENTO — P2-UX: redesign do painel restaurante (02/12/2026)

**Decisão do responsável: PLANEJAR o redesenho visual, ainda sem implementação.** Alvo exclusivo: Painel do Restaurante `/restaurante`; visual inspirado no template Figma **Task Boards Dashboards — Community**, Blue Gray, frame `5094:11688`, já selecionado/aprovado no projeto Revendas. Referência: https://www.figma.com/design/ITcxbWxNIjNFrV1hUP3M3f/Task-Boards-Dashboards--Community-?node-id=5094-11688 e `KaueBrunoLopes/orquestrador_revenda_geladeiras/docs/design/DESIGN_SYSTEM.md`.

**Regra absoluta:** mudar apenas layout, componentes visuais, hierarquia, menu, cartões, tipografia, espaçamentos, responsividade e temas; **não alterar nem regredir qualquer solicitação/chamado, notificação, som, ordem de prioridade, ação de atendimento/conta/liberação, sessão, NFC, API, D1, WebSocket, autenticação, dados ou permissões**. Não redesenhar Admin TOORU, NFC cliente nem KDS autônomo. Respeitar personalização e marca do restaurante e o modo escuro existente.

**Sequência:** branch/PR exclusivo de frontend; pode ser desenvolvida **em paralelo** ao backup GitHub Actions e às interfaces P2-B, sem segurar outras funcionalidades. Requer testes E2E/regressão das interações do painel, screenshots desktop/mobile, teste de reconexão/notificações, CI verde e aprovação visual antes da publicação. Design somente; sem migração D1. Não copiar ativos externos sem verificar licença.

**Registro de planejamento:** linha `P2-UX (trilha visual paralela)` adicionada a `docs/VERTICE_OPERACAO_INTEGRADA_ESPECIFICACAO_TECNICA_PLANO.md`; cronograma funcional original P0–P7 preservado.

## 1. Missão, metas e modo de trabalho da TOORU

A TOORU quer transformar o atendimento NFC já operante em homologação em uma plataforma SaaS **modular** para restaurantes, sem perder nenhuma função anterior, com: experiência mais confortável/ágil para o cliente, menos necessidade de procurar o garçom, organização do salão, tomada de pedidos, produção, comanda/conta, rastreabilidade e controle da operação.

**Diretrizes de execução dadas pelo responsável:**
- Avançar autonomamente em análise, documentação, código, testes sintéticos/local/CI e preparação de branches/PRs; **acionar o proprietário somente quando indispensável** para decisões, configurações de computador/conta, segredos, pagamentos ou autorizações de operação real.
- Projetar barato e escalável; política **Free-first**, sem contratação ou upgrade automático de Cloudflare/GitHub/IA.
- Usar testes e evidências reais. Distinguir `implementado em branch`, `CI aprovado`, `publicado em homolog`, `testado remotamente` e `liberado em produção`.
- Operar com mudanças reversíveis, migrações aditivas, testes multiempresa e checkpoints.
- Interface moderna, clara, responsiva e profissional, sem estética genérica; branding TOORU bordô `#8B0F14` e creme `#F4EDE4`, adaptável às marcas dos restaurantes.

## 2. Arquitetura e estado funcional preexistente (legado)

**Stack:** monorepo Node/npm, frontend React + TypeScript + Vite; backend Cloudflare Workers TypeScript; Cloudflare D1 (SQL/SQLite), Durable Objects com WebSocket Hibernation, outbox persistente e Cron; CI via GitHub Actions. Interfaces no mesmo host por política de cookie: cliente NFC `/t/{publicTagId}`, restaurante `/restaurante`, TOORU `/admin`. Ambiente homolog: `https://orquestra-homolog.kauenegeko.workers.dev` (não usar como URL permanente de NFC comercial). Banco exclusivo homolog: `orquestra-homolog-db`; configuração: `services/api/wrangler.homolog.toml`.

**Já implementado no histórico de homologação, sujeito a comprovação remota específica:** placa/tag NFC permanente e abertura de atendimento, chamar garçom, pedir conta, solicitações rápidas, cardápio externo/informações, avaliação Google após conta, identificação opcional (nome/telefone) sob regras LGPD, dashboard com salas/mesas/chamados, múltiplos operadores e isolamento por restaurante, WebSocket/reconexão, painel Admin com MFA, modo escuro, indicadores de consumo, Cron/outbox, encerramento/liberação e administração de cadastros. PRs #92 (som), #94–#98 (identificação/privacidade/exibição), #99–#100 (auditoria) constam mesclados em `chore/homolog-cloudflare`. Isso **não significa que cada fluxo está homologado ponta a ponta em produção**.

**Risco crítico conhecido:** a conclusão de chamado `BILL` no legado libera a mesa. No novo modo com comanda/financeiro, `BILL` precisa **apenas solicitar conferência** e a mesa só pode ser liberada após fechamento financeiro. Proteger também rotas de liberação manual, liberação geral, suspensão/arquivamento. **Com o módulo novo OFF, preservar comportamento legado.**

## 3. Estado histórico do GitHub em 26/11/2026 (ver atualização executiva de 02/12/2026 acima)

| Recurso | Estado verificável |
|---|---|
| Repositório | `KaueBrunoLopes/Orquestra` **privado**, default `main` |
| `main` | SHA `18ff4f05b5b28ea14ccecc4ffbfeb71f158d86f6`, sem alteração pelas expansões |
| `chore/homolog-cloudflare` | SHA `fc07f94b53234aa65406d5552fb7f45370431aed`, legado antes das expansões |
| Snapshot do código | `snapshot/vertice-pre-expansao-2026-11-24` → **`fc07f94b53234aa65406d5552fb7f45370431aed`** |
| Snapshot dos requisitos | `snapshot/vertice-requisitos-aprovados-2026-11-24` → **`8fe97b841fc343aeb062a418f61ed8019947f8ea`** |
| PR #101 — documentação | **aberto, não mesclado**; branch `docs/vertice-operacao-integrada-requisitos` → base homolog |
| PR #102 — P0/P1 | **draft aberto, não mesclado**; `feat/vertice-p0-base-catalogo` → base PR #101; SHA `7b8f787f7f79fa9842ab2f5f7bdf01eb84bd0920` |
| PR #103 — P2 | **draft aberto, não mesclado**; `feat/vertice-p2-permissoes-cadeiras` → base PR #102; SHA pré-atualização documental `fe08bee96ff2e0463482dea53b0803223dba7296` |
| PR #104 P2-B — login da equipe | **draft aberto**, `feat/vertice-p2-login-staff` → base PR #103; SHA funcional `938c853f5ddf428eb86e96f3087613f5543426f5`; CI sucesso 27/11/2026 |
| CI dos últimos SHAs funcionais | P0/P1 **success**, run `45426075197`; P2 **success**, run `45427080656` (24/11/2026) |
| D1 remoto | **Sem backup externo criptografado + restauração isolada confirmados**; não aplicar migrations 0016/0017/0018 remotamente |
| Segurança/go-live | `ops/launch-evidence42d.json` registra `releaseApproved=false`; várias aprovações continuam `false` |

PRs:
- https://github.com/KaueBrunoLopes/Orquestra/pull/101
- https://github.com/KaueBrunoLopes/Orquestra/pull/102
- https://github.com/KaueBrunoLopes/Orquestra/pull/103
- https://github.com/KaueBrunoLopes/Orquestra/pull/104

**Observação de temporalidade:** após adicionar este arquivo à branch P2, o SHA de ponta da branch mudará **somente por documentação**. Os SHAs acima são referências ao estado funcional auditado; reconsultar GitHub para o SHA atual e CI correspondente. Não alterar as referências de snapshots.

## 4. Decisões de produto APROVADAS — síntese fiel (41 decisões + 3 complementos)

O documento-mestre **congelado** tem a matriz completa em `docs/VERTICE_DOCUMENTO_MESTRE_APROVADO_2026-11-24.md`. Não editar como se fosse rascunho. Requisitos detalhados em `VERTICE_OPERACAO_INTEGRADA_REQUISITOS.md` e especificação em `VERTICE_OPERACAO_INTEGRADA_ESPECIFICACAO_TECNICA_PLANO.md`.

**R1:** origem do pedido configurável (garçom, cliente NFC ou ambos); mapa e lista de cadeiras; cozinha unificada ou setorizada; total por mesa/cadeira; modos digital/manual/automático de impressão (automático futuro).  
**R2:** pedido NFC vinculado **à mesa**, nunca à cadeira; aprovação NFC pelo garçom ou automática; etapas de preparo configuráveis; catálogo com categorias, produto, foto, descrição, preço (sem adicionais/combos/estoque); perfis/permissões; fechamento e pagamentos **externos**; pacotes SaaS.  
**R3:** comanda aberta em rodadas aditivas; cadeiras numeradas/geradas automaticamente por quantidade; NFC coletivo; status por item e aviso parcial ao salão; garçom autorizado pode cancelar mesmo em preparo sem estornar dinheiro; notas curtas; impressão setorizada, fila persistente, reimpressão auditada; sem internet **bloquear lançamento**, sem fila offline; transferências rastreadas; fechamento com pagamentos parciais e proteção de pendências.  
**R4:** identidades individuais e PIN por dispositivo autorizado, gerência com autenticação reforçada; RBAC e exceções limitadas; evento operacional de cancelamento separado de ajuste financeiro; impressoras homologadas rede/USB; **impressão manual primeiro**, automática depois; retry/fila/reimpressão auditada; TOORU controla contratação/implantação, restaurante controla operação; catálogo publicado imediatamente; três pacotes + módulos, cobrança por unidade/faixa de mesas; hardware e implantação separados. **KDS digital é obrigatório, impressão não é pré-requisito.**  
**R5:** pedir conta pelo NFC avisa equipe e inicia conferência, **sem liberar mesa até fechar financeiramente**; valor de consumo NFC coletivo dividido igual; cadeiras podem ser acrescentadas em mesa ocupada e só removidas após transferir consumo; desconto/estorno só caixa/gerência; produto esgotado bloqueia novos pedidos preservando histórico; ao marcar `READY`, registrar entrega automaticamente como **presumida** (`AUTO_ASSUMED`), nunca prova física; autorizações de impressão e reimpressão configuráveis e auditadas.

**3 complementos aprovados:** (1) caixa determina expressamente `N` participantes para rateio em centavos exatos com resíduo determinístico; (2) cancelamento de preparo **não** perdoa cobrança até ajuste financeiro por caixa/gerência; (3) exceção gerencial para fechar com pendência exige lançamento de baixa/ajuste com motivo e auditoria, sem apagar saldo silenciosamente.

**Invariantes de engenharia:** D1 como fonte da verdade; isolamento `restaurant_id` em todas as queries/mutações/WS; FK composta; PIN protegido e nunca em logs; preços em centavos inteiros; snapshot de preço e nome no pedido; idempotência por operação; estados por item, ledger financeiro imutável, controle de concorrência; módulos/entitlements **OFF** por padrão, sem regressão de NFC/chamados antigos.

**Exclusões da primeira entrega:** PDV fiscal, TEF, processamento Pix/cartão, emissão fiscal, estoque, ficha técnica, delivery, integrações PDV, combos/adicionais/variações e impressão automática silenciosa.

## 5. Desenvolvimento P0–P7: o que realmente foi entregue

| Pacote | Comprovado em branch | O que falta |
|---|---|---|
| P0/P1 (PR #102) | Migration aditiva `0016_vertice_catalog_p0.sql`; flags de módulos OFF, catálogo por tenant, preço em centavos, disponibilidade, versionamento, regras puras, endpoints API, snapshots e testes TS/SQLite/Worker; CI verde | Interfaces completas do cadastro/cardápio, ativação controlada, testes E2E remotos e integração após gate de backup |
| P2 (PR #103) | Migration `0017`; estrutura funcionários/dispositivos/sessões/permissões/cadeiras; limites financeiros; PIN derivado PBKDF2 100k + pepper; MFA em ações sensíveis; mapa automático; testes TS e SQL com 17 migrações; CI verde | (resolvido em P2-B, exceto telas e MFA individual) |
| P2-B (branch `feat/vertice-p2-login-staff`) | Migration aditiva `0018` (pareamento de aparelho por código de uso único, bloqueio de PIN, auditoria `vertice_staff_audit`); `verticeStaffAuth.ts` + `verticeStaffRoutes.ts`: portal cadastra/edita/desativa funcionário, redefine PIN (recuperação, desbloqueia e encerra turnos), gera código de pareamento (10 min, só digest no banco) e revoga aparelho; aparelho pareado recebe cookie HttpOnly/Strict de 180 dias; login por PIN só em aparelho autorizado, sessão de 12 h presa ao aparelho, 5 erros → bloqueio de 15 min com contagem atômica, limite por IP/aparelho; `verticeStaffAuth()` e `staffMay()` prontos para P3+; tudo 404 com módulo `staff` OFF; sem pepper → 503. Testes: Worker real sobre `node:sqlite` com 18 migrations (fluxo completo, isolamento A/B, revogação, mutação comprovada) + SQL Python | **Telas** de equipe/aparelhos/login; **MFA individual da gerência** (até lá, ações com MFA ficam negadas para sessão de funcionário); secret `STAFF_PIN_PEPPER` em homolog; testes remotos. **NÃO habilitar staff** |
| P3 | Não iniciado como entrega confirmada | Comanda, itens, rodadas, NFC por mesa, idempotência e transferência |
| P4 | Não iniciado como entrega confirmada | KDS digital e etapas/alertas do salão |
| P5 | Não iniciado como entrega confirmada | Impressão manual setorizada e fila/reimpressão auditada |
| P6 | Não iniciado como entrega confirmada | Ledger/caixa, rateio, pagamentos externos, CANCEL versus estorno, `BILL` e liberação segura |
| P7 | Não iniciado como entrega confirmada | E2E real, carga, isolamento, recuperação, piloto controlado e preparo comercial |

**Segredo futuro:** `STAFF_PIN_PEPPER` deverá ser provisionado em Cloudflare por operador autorizado **antes de testes remotos de autenticação staff**. Nunca pedir o valor no chat, copiar para GitHub ou presumir que já foi configurado.

## 6. ONDE PARAMOS — interação no computador da TOORU

A última barreira **não é código**, mas a garantia de recuperação do banco antes de qualquer migração remota.

**O proprietário relatou ter feito:**
1. Git Bash/Node/Wrangler operacionais; `npx wrangler whoami` executado anteriormente (não pressupor validade atual da sessão).
2. Chave pública GPG/Kleopatra preparada, `gpg --list-keys` funcional e diretório informado `/c/VerticeBackups` (reconfirmar existência, acesso e destinatário da chave).
3. Iniciou criptografia BitLocker na unidade `C:`. A **última saída efetivamente fornecida** foi: `Status da Conversão: Criptografia em Andamento`; `11,8%`; `Método: XTS-AES 128`; `Status de Proteção: Proteção Desativada`; protetores `TPM` + `Senha Numérica`.
4. Depois disse “provavelmente finalizou” e pediu “execute”. **NÃO enviou uma nova saída do `manage-bde`**. Logo, 100%/Proteção Ativada **NÃO ESTÃO CONFIRMADOS**.
5. Nenhuma evidência da execução do backup, cópia independente, descriptografia ou restore isolado foi fornecida. **Não afirmar conclusão.**

**PROCEDIMENTO HISTÓRICO/OPCIONAL DE BACKUP LOCAL (não é mais o primeiro gate):** quando o responsável optar por exportar no Windows, solicitar estes três campos de `manage-bde -status C:` no **CMD como administrador**: `Status da Conversão`, `Porcentagem Criptografada`, `Status de Proteção`. Esperado: `Totalmente Criptografado`, `100%`, `Proteção Ativada`. **Não clicar “Desligar BitLocker”.** Confirmar chave de recuperação do BitLocker guardada com segurança fora do PC (não compartilhar). O assistente **não executa comandos no computador do usuário** e não deve afirmar que executou.

**Depois da confirmação do disco e custódia da chave:**
- No Git Bash, entrar na cópia local do repositório certo (não presumir o caminho), verificar `git remote -v`, `git status --short`, branch e presença do script. Não sobrescrever trabalho local. O arquivo `scripts/vertice_backup_homolog_encrypt.sh` existe nas branches P0/P1 e P2, **não foi visto na main**.
- Revisar `services/api/wrangler.homolog.toml` e garantir **somente homologação**. Confirmar `npx wrangler whoami` e identidade/conta corretas. Revalidar `gpg --list-keys`, diretório em volume criptografado, espaço, permissões e ambiente.
- O script valida ambiente/banco, exige **variáveis locais** `VERTICE_BACKUP_HOMOLOG_CONFIRM=YES_HOMOLOG_ONLY`, `VERTICE_BACKUP_GPG_RECIPIENT` (chave **pública** existente) e `VERTICE_BACKUP_DIRECTORY` (diretório fora do repo, ex. `/c/VerticeBackups`). **Não preencher identificador GPG com adivinhação e não pedir chaves privadas**. Orientar um comando por vez e somente quando todos os gates estiverem confirmados.
- O script usa `wrangler d1 export --remote` **somente no D1 homolog**, produz um arquivo SQL temporário `d1.sql` **em claro** no diretório de backup, cifra para `.sql.gpg`, remove o temporário e gera `.sha256`. Por isso **exige disco/volume criptografado e privado**. Atenção: a exportação pode temporariamente afetar a base remota; escolher janela segura. Não rodar o script ainda se BitLocker estiver suspenso/desativado ou o diretório estiver em outro volume sem proteção.
- Após exportação: conferir checksum do arquivo cifrado, copiar cópia **para mídia/cofre externo independente** (também protegido), garantir custódia da chave de descriptografia fora do mesmo local, testar descriptografia sem expor SQL e **restaurar em DB isolado**, com escopo/custo/aprovação específicos. Não importar dados pessoais em CI, não restaurar `orquestra-homolog-db` ativo, não aplicar migrations remotas até teste de recuperação e registro de evidências.

**Scripts/runbooks existentes:** `scripts/vertice_backup_homolog_encrypt.sh`, `docs/VERTICE_MARCO_RECUPERACAO_PRE_EXPANSAO.md`, `docs/RUNBOOK_OPERACAO_RECUPERACAO_VERTICE.md` e `docs/ETAPA_4_2_OPERACAO_BACKUPS_MONITORAMENTO.md`.

## 7. Gates de segurança e produto NÃO liberados

- Recuperação total **PARCIAL**: dois snapshots Git confiáveis, **mas código Git não recupera D1, secrets, Access/WAF, Workers/DO ou mídia NFC**. Time Travel D1 é janela móvel; não é backup externo permanente.
- **Não verificados remotamente:** autenticação HTTP/WS com cookies reais, reconexão/revogação remota, p95/erros do Worker real, restore D1 isolado, rollback Worker remoto, inventário/custódia de secrets, configuração Cloudflare Access/WAF exata por hostname/paths, RBAC/MFA remoto e enforcement de branch protection GitHub (API respondeu 403).
- Access aplicado de forma errada a Worker pode prejudicar WebSocket; rotas públicas NFC devem continuar acessíveis conforme desenho.
- LGPD/NFC físicos têm **aprovação declarada pelo responsável**, não equivalem a auditoria jurídica independente ou relatório de campo. Contratos, retenção, backup, RPO/RTO, suporte e onboarding comercial ainda exigem fechamento.
- `ops/launch-evidence42d.json` é a fonte para os gates `approved:false`; não alterar para verde sem evidência verificável.
- `ops/free-first-policy.json`: `activePlan=free`, automações de backup externo e restore remotos desabilitadas; revisão de capacidade em **70%** e decisão em **85%** são limiares **indicativos** atuais; custos e limites de fornecedor devem ser reconfirmados antes de comprar. **Não contratar sem aprovação.**

## 8. Modelo comercial e go-to-market

**Aprovado:** 3 pacotes progressivos e módulos opcionais; cobrança por restaurante e faixa de mesas; equipamentos/placas NFC e implantação à parte. **Não aprovado:** preços definitivos, impostos, SLA, fabricantes de impressora e conteúdo final de cada oferta.

**Simulação interna NÃO aprovada:** Atendimento R$149/mês + implantação R$590; Operação R$299 + R$1.290; Gestão R$499 + R$2.590; acréscimo preliminar R$79/mês por faixa adicional de 20 mesas. Não publicar tabela, prometer SLA ou vender funcionalidades P3–P7 como prontas. Cálculo tributário de referência do estudo **não** é alíquota fiscal validada da TOORU.

**Posicionamento:** vender ganhos de experiência, praticidade, organização, agilidade e controle do restaurante, não apenas as funcionalidades do QR/NFC.

## 9. Próxima sequência de execução — instruções para outro chat/agente

1. **Reconsultar GitHub e estado atual** de branches/PRs/checks. Ler **este arquivo primeiro**, depois documento-mestre e especificação. Não usar texto antigo (“implementação não iniciada”) como status atual; é um registro histórico pré-P0.
2. **Construir e validar o workflow GitHub Actions de backup criptografado D1/restore isolado**, usando credenciais exclusivamente do Vértice e evitando depender do computador do proprietário. BitLocker é opção, não obrigação. Se optar por export local, confirmar proteção do volume; não presumir acesso remoto ao PC.
3. **Validar backup externo criptografado** com checksum, segunda cópia independente e **restore seguro isolado**, registrando evidência sanitizada e atualizando este contexto. Sem esse gate, continuar apenas tarefas de código/teste **local e PR**, sem publicar/migrar.
4. **Completar P2 em branch segura.** Backend de sessão staff, pareamento de aparelho, lockout e recuperação **feito em P2-B** (não refazer). Falta: telas (portal: equipe e aparelhos; aparelho: parear, escolher funcionário, PIN) e MFA individual da gerência. Preservar PRs encadeados e módulos OFF.
   - **Decisão a confirmar com o proprietário:** em P2-B a gestão de equipe/aparelhos usa o login compartilhado atual do portal do restaurante (mesmo nível de confiança que já administra mesas e chamados). A gerência individual com MFA virá depois; até lá, sessões de funcionário não recebem permissões que exigem MFA.
5. Seguir P3 → P4 → P5 → P6 → P7, com testes TS/SQLite/Worker/CI a cada etapa e interfaces prontas. Resolver risco `BILL`/saldo antes de habilitar módulo financeiro.
6. **Somente após gates efetivamente verificados:** revisar merge/implantação em homolog com autorização técnica, testar fluxos remotos com dados fictícios, organizar piloto, política de custos/SLA, jurídico/segurança, e **pedir aprovação explícita de produção** antes de mexer em `main`.
7. **Atualizar este handoff ao final de cada avanço relevante**, incluindo data UTC, branch/SHA, PR, teste executado + evidência, pendências e *primeira ação exigida do proprietário*. Não modificar commits-snapshot e não inserir segredos/PII.

**Proibido até nova autorização/evidência:** force push/reset destrutivo, alteração de `main`, migrações remotas, restauração in-place, deploy comercial, ativação de novos módulos, compras automáticas, exportação de dados pessoais para logs/GitHub/ChatGPT, afirmar backup ou BitLocker concluído por suposição.

## 10. Índice canônico

- `docs/VERTICE_DOCUMENTO_MESTRE_APROVADO_2026-11-24.md` — 41 decisões + 3 complementos (congelado).
- `docs/VERTICE_OPERACAO_INTEGRADA_REQUISITOS.md` — detalhamento R1–R5 (histórico do congelamento, não status vivo).
- `docs/VERTICE_OPERACAO_INTEGRADA_ESPECIFICACAO_TECNICA_PLANO.md` — modelos, máquinas de estado, APIs propostas, testes e fases P0–P7.
- `docs/VERTICE_MARCO_RECUPERACAO_PRE_EXPANSAO.md` — SHA, limitação de recuperação e gate do D1.
- `docs/ETAPA_4_1_AUDITORIA_FINAL_SEGURANCA_HOMOLOG.md` — lacunas Access/WAF/GitHub.
- `docs/ETAPA_4_2_D_RELATORIO_CONSOLIDADO.md` e `ops/launch-evidence42d.json` — tipo de evidência/gates.
- `docs/VERTICE_OPERACAO_INTEGRADA_PROPOSTA_COMERCIAL_CUSTOS.md` — hipóteses de preços e infra, não oferta aprovada.
- `scripts/vertice_backup_homolog_encrypt.sh` — exportação somente de homolog, criptografia GPG, não executada nesta conversa.
- `README.md` — visão da estrutura/execução histórica.
