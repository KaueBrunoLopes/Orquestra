# Orquestra Restaurante — contexto vigente

**TOORU | Vértice é o nome técnico interno | Revisão 08/12/2026.**

Leia este arquivo primeiro. Estado factual no checkpoint UX22 publicado em homolog e produção; novo cardápio MENU-P0/P1 em planejamento/candidato; revalidar SHA e runs no GitHub antes de trabalhar. Este documento é a entrada viva do projeto, não uma segunda especificação de produto. O contexto anterior foi preservado integralmente em [histórico até UX21](historico/CONTEXTO_VERTICE_ATE_UX21_2026-12-08.md). Decisões aprovadas continuam válidas, salvo substituição expressa posterior. Em conflito, usar evidência do runtime para estado técnico e decisão aprovada para regra de negócio; registrar inconsistências. Não usar apêndices antigos como status atual.

## 1. Checkpoint verificável

| Item | Estado no momento da auditoria |
|---|---|
| Homologação | UX22, SHA `3c27af3e171833b2b510b35b9068d0642400f4d3`, deploy 48142020639 success |
| Produção | Mesmo SHA UX22, deploy 48147055687 terceira tentativa success; CI main 48147055704 success |
| Validação | UX22: CI PR 48140192333, navegador 48140191695, CI corretivo 48143865371 tentativa 2, CI main 48147055704 success |
| D1 | 37 migrations versionadas, 0001–0037; homolog migrações aplicadas pelo workflow, produção checagem sem pendências no deploy UX21 (backup/migração 0037 skipped por não serem necessários) |
| Backup real homolog | UX22: 48140393489, restore local OK, artefato 16204352316, vinculado exclusivamente ao SHA UX22; não autoriza outro SHA nem é backup produção |
| UX20 | Publicada em produção pelo run 48067741605; splash sincronizado, fallback e retry |
| UX21 | Publicada; menus internos sem animação e atraso de fechamento, UX20 preservada; teste físico e métricas pendentes |
| Solicitações rápidas compactas | Pedido do proprietário: no celular/tablet (≤899 px) Ativo, Botão próprio e ↑ ↓ 🗑 ficam numa linha e setor/prazo/urgente lado a lado; só CSS em `restaurantUx.css`, computador inalterado; varredura confere 360/412/600/820 px. Homologação primeiro, produção só com OK |
| SEC01 | Publicada em ambos ambientes no PR #181. Proprietário informou conclusão da reconfiguração do autenticador após emitir novo código emergencial autorizado. Novo login independente e contagem de códigos não verificados nesta auditoria |
| PR #176 | UX19 progressiva superada pela UX20; não promover |
| PR #162 | Testes fullstack antigos, avaliar cobertura incremental antes de incorporar |
| Comercial | Produção já existe e recebe releases autorizados individualmente. Não confundir publicação técnica com confirmação de clientes ativos, certificação comercial, LGPD ou aceite integral de todos os módulos |
| Refinamento | REF-00/01/02/03/04A publicadas; REF-04B Safari adiada por decisão do proprietário; UX22 publicada; novo projeto MENU-P0/P1 prioritário por decisão do proprietário, REF-05 permanece pendente |

O release Tomschef 07/12 foi executado de forma isolada (run 47840346231), importou perfil novo inicialmente suspenso; ativação posterior não foi verificada nesta auditoria. Não reexecutar importação. Migração 0037 entrou antes da UX18, UX20 e UX21. Não reabrir provisionamento.

## 2. Produto e módulos

Orquestra Restaurante é um SaaS modular para atendimento presencial e operação de restaurantes. Nome Vértice permanece nos identificadores técnicos. Não confundir com `KaueBrunoLopes/orquestrador_revenda_geladeiras`.

| Interface | Caminho | Identidade |
|---|---|---|
| Cliente NFC/QR | `/t/{publicTagId}`, variantes /n e /q | Sessão vinculada a tag/mesa/ocupação; sem login obrigatório |
| Restaurante | `/restaurante` | Credencial operacional compartilhada, limite 3 sessões |
| Equipe | `/equipe` | Aparelho pareado + PIN individual, autorização por perfil |
| Administração TOORU | `/admin` | Conta individual + MFA obrigatório |
| Fila pública | `/fila/...` | Fluxo público por configuração; confirmar path exato no código |

Recursos públicos/legado: chamado garçom, pedir conta, rápidos e opções/subopções com quantidade, cardápio externo/nativo conforme configuração, identificação opcional, avaliações, Wi-Fi, redes, campanhas, tema, fila e satisfação. Painel/Admin: mesas, tags, sessões, chamadas, indicadores, configurações, catálogo, marca, módulos e acesso. Recursos por restaurante; existência no código não prova ativação individual.

Módulos contratáveis: `menu`, `staff`, `orders`, `kds`, `billing`, `manualPrint`, `loyalty`. Ordem de configuração: restaurante, mesa/tag, credencial, ativação; cardápio/equipe, gerente ativo criado pela TOORU, pedidos/KDS, caixa, impressão. Clube exige Equipe conforme decisão vigente. Não alterar módulos operacionais com ocupações/comandas abertas; respeitar pré-requisitos de cada módulo. Desligar equipe revoga sessões. Permissões são verificadas no servidor e interface só mostra ferramentas permitidas. Gerente sem MFA (decisão 05/12), PIN + aparelho e controles existentes; MFA Admin TOORU não pode ser relaxado. Ver documento-mestre e histórico para detalhes.

## 3. Arquitetura e ambientes

Monólito modular: React 19 + TypeScript + Vite em `apps/web`, Worker TS em `services/api`, D1 SQLite como fonte de verdade, Durable Object RestaurantHub (WebSocket Hibernation), outbox e Cron horário, Workers AI para opções de tema validadas, assets SPA. Same-origin e cookies. Rotas /api/v1, `index.ts` + `routes/` + `domain/` + `auth/`; frontend `cliente/`, `admin/`, `restaurante/`, `club/`, `fila/`, `shared/`. Ver [mapa e riscos](ARQUITETURA_E_REFINAMENTO.md).

| Ambiente | Branch/config | Recursos |
|---|---|---|
| Local | `wrangler.toml`, IDs de exemplo | D1 local, dados fictícios |
| Homologação | `chore/homolog-cloudflare`, `wrangler.homolog.toml` | `orquestra-homolog`, `orquestra-homolog-db`, https://orquestra-homolog.kauenegeko.workers.dev |
| Produção | `main`, `wrangler.production.toml` | `vertice-producao`, `vertice-producao-db`, https://restaurante.toorusolucoes.com.br |

Configs em services/api; destinos, IDs, namespaces de rate limit, chaves e dados separados. Paridade funcional versionada (Workers AI e CUSTOMER_IDENTITY_LEGAL_APPROVED=true em ambos). Isso não comprova secrets, módulos por restaurante ou status legal. Preservar domínio público definitivo das placas. Não usar homolog em placa comercial.

Local Node 22 + npm: `npm ci`, `npm run build -w apps/web`, `npm run db:migrate:local`, `npm run dev` (localhost:8787). Não usar db:migrate:remote ou deploy manual para contornar fluxo.

## 4. Regras de negócio essenciais

Fonte: [documento-mestre congelado](VERTICE_DOCUMENTO_MESTRE_APROVADO_2026-11-24.md), [requisitos](VERTICE_OPERACAO_INTEGRADA_REQUISITOS.md), [especificação técnica](VERTICE_OPERACAO_INTEGRADA_ESPECIFICACAO_TECNICA_PLANO.md), [Clube](VERTICE_CLUBE_BENEFICIOS_2026-12-06.md) e decisões posteriores no histórico.

- Pedido NFC é da mesa; pedidos internos por cadeira/coletivo conforme regras. Idempotência, agrupamento de chamados rápidos e quantidade, status/pedido de conta e liberação sincronizados. No legado, fechamento segue painel; com módulos, não liberar antes da quitação/guardas operacionais. Pedido de conta mantém janela de desfazer prevista.
- Cancelamento de preparo não perdoa cobrança; desconto/estorno só autorizado; entrega READY é presumida, não prova física. Ledger imutável, centavos, snapshots, transações, reconciliação, permissão e auditoria.
- Offline bloqueia mutações; nenhuma fila offline. D1 é verdade e WebSocket/outbox sincroniza, reconexão reconsulta.
- Clube: saldo e regras por restaurante, registro e resgate autorizados, créditos após quitação/confirmados, referência única; identificação opcional com base/consentimento conforme fluxo. Não criar cadastro obrigatório na placa.
- Fora do escopo do núcleo publicado: PDV fiscal, TEF, integração Pix/cartão, estoque, delivery, combos/adicionais e impressão automática. Nova missão de 08/12 inclui planejar extensões aditivas de variações/complementos/combos/promoções do cardápio em homologação, não altera contratos vigentes nem autoriza ativação comercial.
- UI: Blue Gray, cores do restaurante e configurações aprovadas. NFC claro na versão UX21; Admin/restaurante/equipe modos conforme telas vigentes. UX20 splash com logo, sessão e recursos essenciais antes de revelar, min 450 ms, mídia/fontes fallback após 5 s, retry por demora; não prometer abertura instantânea. UX21 menus sem animação e blur, fechamento síncrono; Cardápio/Clube consultam sob demanda. Preservar foco/teclado/feedback.

## 5. Segurança

[Política permanente](VERTICE_PADRAO_SEGURANCA_REVENDAS.md). Guardas de tenant, sessão, permissão e CSRF/Origin, cookies HttpOnly/Secure fora de dev, no-store, throttling, revogação, idempotência, criptografia e auditoria. D1 queries por tenant. Sem expor dados reais em CI, logs ou chat. Gestor de equipe usa PIN/aparelho pareado; TOORU Admin com senha e TOTP. Não alterar regra de MFA nem rodar scripts de reset homolog em produção.

SEC01 foi publicada sobre UX21 e a configuração foi confirmada pelo proprietário (relato). O incidente de INVALID_MFA_CODE foi recuperado via procedimento autorizado de código de uso único; causa raiz não foi comprovada. SEC01 disponível em produção: gestão em Admin > Configurações, contagem de códigos disponíveis, rotação TOTP mediante senha e prova do fator anterior (ou recuperação válida para troca de autenticador), validação do novo TOTP antes da troca, 10 códigos de uso único exibidos uma vez, revogação de outras sessões e auditoria. Sem migração ou troca de chave global. CI/browser e deploy passaram; confirmar novo login independente e dez códigos disponíveis; salvar códigos fora do navegador antes de sair da tela. Não alegar que evita toda futura perda de acesso. WAF/Access, HTTP/WS remoto autenticado, fechamento imediato de WS revogado, métricas reais, restore remoto isolado, rollback remoto e testes físicos ainda exigem evidências. Não classificar gates skipped/locais como remotos aprovados.

## 6. Segredos e variáveis (apenas nomes, nunca valores)

- GitHub Actions: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, VERTICE_HOMOLOG_BACKUP_API_TOKEN, VERTICE_HOMOLOG_BACKUP_PASSPHRASE; VERTICE_PRODUCTION_BACKUP_API_TOKEN e VERTICE_PRODUCTION_BACKUP_PASSPHRASE usados na exceção 0037/backup de produção.
- Worker: ADMIN_ENCRYPTION_KEY, CUSTOMER_DATA_KEY, STAFF_PIN_PEPPER; STAFF_MFA_ENCRYPTION_KEY legado, preservar até auditar. CF_ANALYTICS_* opcionais: presença/escopo não confirmados nesta revisão.
- ORQUESTRA_HOMOLOG_DEPLOY_ENABLED=true controla homolog. VERTICE_HOMOLOG_APPROVED_DEPLOY_SHA e VERTICE_HOMOLOG_BACKUP_RUN_ID foram substituídas pela etiqueta segundo histórico; confirmar todas as refs antes de retirar. Não remover secret automaticamente.
- Não copiar, rotacionar ou registrar chaves; cofre independente por ambiente. Não pedir credenciais ou códigos MFA no chat.

## 7. Publicação segura (nenhuma exceção para documentação)

1. Branch de trabalho a partir da homolog atual, PR draft para `chore/homolog-cloudflare`. Conferir diff e SHA, CI e browser exatos, fast-forward possível.
2. Proprietário KaueBrunoLopes aplica etiqueta `vertice-backup-homolog` no PR daquele SHA. Workflow espera CI/browser, exporta D1 homolog, cifra TOORUBK1, restaura localmente e guarda artefato. Backup válido 24 h; não usar teste sintético como real.
3. Com autorização, avançar homolog por fast-forward sem force, com lease/expected SHA. Deploy exige autorização, evidência backup, CI/browser e destino, repete gates; migrações só homolog, Worker e smoke. Confirmar sucesso do job real.
4. Produção: aprovação separada do proprietário, mesmo SHA publicado em homolog; main fast-forward sem force. `deploy-producao.yml` valida CI/browser e paridade; bloqueia migrações pendentes exceto 0037 explicitamente autorizada, que exige backup de produção, ensaio e confirmação. Novas migrations exigem novo plano/gate. Confirmar build/deploy, health e rotas protegidas. Não repetir provisionamento ou release Tomschef.
5. Atualizar estado com runs, SHA, ambiente e escopo. Não publicar se falha, divergência, backup inválido ou autorização ausente. Documentação isolada pode ficar em PR até candidata de código; não fazer push direto só por docs.

## 8. Backup e recuperação

TOORUBK1 AES-256-GCM/scrypt, SHA-256, manifesto, restore-report, integridade SQLite/FK/prefixo contínuo e restauração D1 local descartável. Artefato privado 90 dias, validade gate 24 h; cópia independente cifrada e frase em cofre separado. Scripts backup-crypto, restore-check, vertice_backup_actions, verify/resolve_backup_evidence. Backup homolog não protege produção. Não usar Time Travel como substituto de backup, nem fazer restore no banco ativo. Git não recupera dados, chaves, DO, mídia ou configuração Cloudflare. Ver [runbook](RUNBOOK_OPERACAO_RECUPERACAO_VERTICE.md).

## 9. Rollback

Distinguir regressão UI, API/Worker, dado e incidente de segurança. Congelar mudanças; preferir reversão pequena e compatível com schema, validar local/dry-run, confirmar SHA e autorização. Não desligar módulo com ocupações/comandas abertas; respeitar guardas. Inventário read-only de versões não prova rollback. Recuperação de D1 somente em ambiente separado autorizado, validar dados e tenant antes de trocar tráfego; nenhuma migration down ou restore in-place. Sem force push. Procedimento e risco no runbook.

## 10. Testes e orçamento

`npm run typecheck`, `npm test`, testes SQL Python, Worker+D1 local, simulações e browser build real, budget público, backups sintéticos e real, paridade, gates Free-first. `.github/workflows/ci.yml`, `vertice-staff-ui.yml`, deploy homolog são fontes do conjunto atual. Testes de navegador cobrem Chromium/Android, WebKit/iPhone, Firefox estreito, desktop em casos NFC; outros cenários conforme script. Não confundir ambiente simulado, real local, remoto anônimo, autenticado e aparelho físico. Budget público gzip JS <180 kB, CSS <65 kB conforme script; sem métricas p95 físicas confirmadas. Não diminuir testes para aprovar limpeza.

## 11. Próximos passos — modo refinamento

1. [REF-01] SEC01 publicada e configuração informada pelo proprietário; confirmar novo login independente e guarda/contagem dos códigos. Não promover #177 ou #180 separadamente.
2. [REF-02] Publicada; Access/WAF, WS autenticado e DR remoto independente pendentes. REF-03 e REF-04A publicadas.
3. [REF-04] Baseline automatizada aprovada (run 48089195953). Safari específico adiado pelo proprietário; manter cobertura e pendência física/remota. [UX22] Design do Clube NFC aprovado para homologação; sem regras novas. Ver UX22_CLUBE_GAMIFICADO.md.
4. [REF-05–11] Refatorar verticalmente index.ts, telas e CSS, simplificar dependências e CI somente com equivalência; paginação/SQL mediante métricas, cobertura E2E incremental; classificar código/branches/variáveis legadas antes de excluir.
5. Concluir critérios de manutenção no [prompt mestre](PROMPT_MESTRE_REFINAMENTO.md).

Pendências completas e prioridades em [ARQUITETURA_E_REFINAMENTO.md](ARQUITETURA_E_REFINAMENTO.md). Não abrir novos módulos no refinamento sem autorização. Não confundir estado publicado com maturidade de todas as jornadas.

## 12. Regras permanentes

Free-first; atenção a 70% e análise de upgrade a 85% conforme ops/free-first-policy.json; não contratar sem decisão. Preservar placas, ambientes, dados e migrations. Trabalhar incrementalmente, candidato único para mudança operacional, evidência real, sem segredos no chat. Atualizar contexto e documentação no PR; manter histórico preservado. Não excluir código/recursos sem dependências comprovadas, rollback e autorização destrutiva. Não reescrever produto por estética.

## 13. Índice

- [Auditoria REF-02](REF02_SEGURANCA_OPERACIONAL.md)
- [Auditoria de arquitetura e backlog REF](ARQUITETURA_E_REFINAMENTO.md)
- [Prompt mestre de refinamento](PROMPT_MESTRE_REFINAMENTO.md)
- [Prompt de retomada](PROMPT_RETOMADA_VERTICE.md)
- [Runbook de operação e recuperação](RUNBOOK_OPERACAO_RECUPERACAO_VERTICE.md)
- [Documento-mestre aprovado](VERTICE_DOCUMENTO_MESTRE_APROVADO_2026-11-24.md), [requisitos](VERTICE_OPERACAO_INTEGRADA_REQUISITOS.md), [especificação técnica](VERTICE_OPERACAO_INTEGRADA_ESPECIFICACAO_TECNICA_PLANO.md), [proposta/custos anteriores](VERTICE_OPERACAO_INTEGRADA_PROPOSTA_COMERCIAL_CUSTOS.md) (não presumir preço vigente)
- [Clube](VERTICE_CLUBE_BENEFICIOS_2026-12-06.md), [UX1–4](VERTICE_UX_REVISAO_E_PLANO_2026-12-05.md), [UX20](PROMPT_UX20.md)
- [Segurança](VERTICE_PADRAO_SEGURANCA_REVENDAS.md), [auditoria anterior](ETAPAS_17_18_AUDITORIA_E_PLANO_LIBERACAO_VERTICE.md)
- [Histórico até UX21](historico/CONTEXTO_VERTICE_ATE_UX21_2026-12-08.md), [histórico anterior](historico/), [spec original v1.2](spec_v1_2/)
- ops/launch-evidence42d.json (manifesto histórico, não atualizar como aprovado sem nova evidência), ops/vertice-pilot-simulation-evidence.json (simulação), workflows e logs GitHub.


## Nova missão — Cardápio digital (08/12/2026)

[Auditoria e plano MENU-P0](MENU_P0_AUDITORIA_E_PLANO.md), [benchmark](benchmark-cardapio-menudino/README.md), [decisão de pedidos diretos](benchmark-cardapio-menudino/DECISAO-PEDIDOS-DIRETOS.md) prevalece sobre hipótese consultiva. Preservar NFC coletivo e a fonte única de pedidos; não ativar flags existentes. Segurança de autorização presencial e evidência visual direta são gates explícitos. A nova missão autoriza desenvolvimento/homologação com gates, não produção. Separar fases e não publicar candidato enquanto os requisitos aplicáveis não estiverem comprovados.


## Checkpoint MENU-P6/MENU-P7 — 09/12/2026
Este checkpoint substitui os estados de branches/versões desatualizados no início do documento: produção UX22 3c27af3e171833b2b510b35b9068d0642400f4d3; homolog MENU-P6 ba65f35a9dc60731a7c808431fd616d50f70e09e (PR #193, deploy 48322890654, CI 48322890578, navegador 48320052758, backup real homolog 48322512948 com restore local). Migrations 0038–0040 em homolog, ainda não autorizadas em produção. Proprietário reportou aprovação física dos oito itens da jornada. MENU-P7 em preparação de gate de migração, não publicação. Política de presença física pendente de decisão; acesso remoto por link não comprova presença. Ver seção MENU-P7 de MENU_P0_AUDITORIA_E_PLANO.md para os gates e limitações. Não reabrir P0–P6; REF-05 permanece pausada.


## Decisão operacional vigente — envio direto (09/12/2026)
O proprietário determinou que o pedido finalizado no site pode seguir diretamente para a cozinha, pois a jornada possui revisão e confirmação explícita. Preservar o fluxo existente sacola → revisão sem gravação → confirmação → registro na comanda e KDS, respeitando origem NFC e módulos ativos. Aprovação pela equipe continua opção por restaurante, não obrigatória globalmente. Não introduzir código temporário como pré-requisito deste release nem ativar/desativar módulos ou aprovação de estabelecimentos automaticamente. A confirmação reduz enganos, mas não demonstra presença física: link permanente compartilhado pode originar pedido remoto; manter essa limitação documentada e reavaliar controle presencial conforme risco operacional. Não declarar presença verificada. Manter sessão/ocupação válida, isolamento, revisão, idempotência, limites e demais guardas existentes. Decisão de fluxo não equivale a autorização de migração/deploy de produção; gates MENU-P7 mantidos.
