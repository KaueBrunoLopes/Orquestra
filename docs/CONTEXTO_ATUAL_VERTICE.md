# Vértice — documento único do projeto

> **Leia este arquivo primeiro.** Ele substitui o antigo contexto de 98 KB (guardado em
> [historico/CONTEXTO_VERTICE_ATE_2026-12-03.md](historico/CONTEXTO_VERTICE_ATE_2026-12-03.md)).
> Atualize-o no mesmo PR de qualquer mudança relevante. Evidência verificável e o checkpoint
> mais recente prevalecem sobre registros antigos; decisões de produto aprovadas continuam válidas.

Última revisão: 03/12/2026.

---

## 1. Estado atual em uma tabela

| Item | Estado verificado |
|---|---|
| Homologação (`chore/homolog-cloudflare`) | `5f0fa2c1473329a9a3f01da267093072433c10d2`, publicada pelo deploy [47005562589](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/47005562589) em 03/12/2026 00:43 UTC |
| Produção (`main`) | `18ff4f05b5b28ea14ccecc4ffbfeb71f158d86f6`, **preservada**, sem os módulos novos |
| Banco D1 de homologação | 30 migrações aplicadas (0001–0030); nenhuma migração nova pendente |
| Último backup real | Run [47002786393](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/47002786393), artefato 15670273693, TOORUBK1, 30 migrações, restauração isolada OK (vale 24 h; já venceu) |
| Desenvolvimento P0–P7 | Concluído e publicado **só** em homologação |
| Regressão legada (7 testes) | Aprovada pelo proprietário em 02/12/2026 (NFC, chamar garçom, receber/atender, pedir conta, liberar mesa, sincronização entre navegadores, isolamento) |
| Chaves da equipe no Worker homolog | `STAFF_PIN_PEPPER` e `STAFF_MFA_ENCRYPTION_KEY` cadastradas em 02/12/2026. **Não girar a chave MFA** sem procedimento de recuperação |
| Piloto (etapas 5–14) | Coberto pela simulação automática `scripts/vertice_pilot_simulation_local.mjs` (230 verificações, no CI) |
| Aceite visual Blue Gray | **Aprovado** pelo proprietário em 03/12/2026 (painel `/restaurante`, claro e escuro) |
| Impressão física | **Pendente** (sem impressora). Bloqueia só a liberação comercial do módulo Impressão manual |
| Liberação comercial / produção | **Não autorizada** |

## 2. O que é o Vértice

Plataforma SaaS modular da TOORU para restaurantes, construída sobre o atendimento NFC que já existia
(projeto antigo "Orquestra"). Três interfaces no mesmo domínio (por causa dos cookies):

| Interface | Caminho | Quem usa | Acesso |
|---|---|---|---|
| Cliente NFC | `/t/{publicTagId}` | Cliente na mesa | Placa NFC/QR, sem login |
| Painel do restaurante | `/restaurante` | Restaurante | Login compartilhado (máx. 3 sessões, 24 h) |
| Equipe individual | `/equipe` | Garçom, cozinha, caixa, gerente | Aparelho pareado + PIN; gerente com MFA |
| Administração TOORU | `/admin` | TOORU | Senha individual + TOTP |

Endereços de homologação: <https://orquestra-homolog.kauenegeko.workers.dev/admin>,
`/restaurante` e `/equipe`. Não usar esse endereço em placas NFC comerciais.

### Módulos Vértice (todos desligados por padrão)

| Módulo (Admin → Configurações → Recursos contratados) | Chave interna | Observação |
|---|---|---|
| Cardápio interno | `menu` | Categorias, produtos, foto, preço em centavos, esgotado |
| Equipe individual | `staff` | Funcionários, aparelhos, PIN, permissões; exige as chaves da equipe no Worker |
| Pedidos e comandas | `orders` | Comanda por rodadas, pedidos NFC (por mesa) e de garçom, transferências |
| Cozinha digital (KDS) | `kds` | Obrigatório com Pedidos; etapas e setores |
| Caixa avançado | `billing` | Pagamentos parciais, estorno, rateio, ledger imutável |
| Impressão manual | `manualPrint` | Diálogo do navegador; fila, tentativa e reimpressão auditadas |

Ativar Pedidos/Caixa exige não haver ocupação nem comanda aberta. Desligar Equipe revoga todas as sessões.
Com os módulos desligados o restaurante funciona exatamente como o legado.

## 3. Arquitetura

- **Backend:** Cloudflare Worker em TypeScript (`services/api/src`). Rotas em `index.ts`, domínio em `domain/`,
  guardas em `auth/` (CSRF por escopo, MFA da equipe, bloqueio de escrita), tempo real em `hub.ts`.
- **Dados:** Cloudflare D1 (SQLite). Migrações aditivas em `database/migrations` (0001–0030).
- **Tempo real:** Durable Object `RestaurantHub` com WebSocket Hibernation, outbox persistente e Cron de hora em hora.
- **Frontend:** React + TypeScript + Vite (`apps/web/src/{cliente,restaurante,admin,shared}`), servido como assets do Worker.
- **Visual:** tema Blue Gray com modo escuro e responsivo (aprovado). Marca TOORU bordô `#8B0F14` e creme `#F4EDE4`.
- **CI/CD:** GitHub Actions (seção 7). Política Free-first: só planos gratuitos (`ops/free-first-policy.json`).

### Ambientes e recursos

| Ambiente | Worker | D1 | Configuração |
|---|---|---|---|
| Local | `wrangler dev` | D1 local | `services/api/wrangler.toml` (IDs de exemplo) |
| Homologação | `orquestra-homolog` | `orquestra-homolog-db` (`eb3fafcf-c853-40a1-8acb-38b5e9210284`) | `services/api/wrangler.homolog.toml` |
| Produção | não provisionado para o Vértice | — | — |

O Revendas (`orquestrador_revenda_geladeiras`) é outro produto: nunca misturar bancos, segredos ou workflows.

### Rodar localmente

```bash
npm ci
npm run build -w apps/web
npm run db:migrate:local
npm run dev            # http://localhost:8787
```

## 4. Regras de negócio essenciais

A fonte é o documento-mestre congelado [VERTICE_DOCUMENTO_MESTRE_APROVADO_2026-11-24.md](VERTICE_DOCUMENTO_MESTRE_APROVADO_2026-11-24.md)
(41 decisões + 3 complementos), detalhado em [requisitos](VERTICE_OPERACAO_INTEGRADA_REQUISITOS.md) e
[especificação técnica](VERTICE_OPERACAO_INTEGRADA_ESPECIFICACAO_TECNICA_PLANO.md). Resumo do que não pode quebrar:

- Pedido NFC é da **mesa**, nunca da cadeira; aprovação pelo garçom ou automática.
- "Pedir conta" pelo NFC só avisa e inicia conferência: **a mesa só é liberada depois do fechamento financeiro** (com módulos ligados).
- Cancelar preparo não perdoa cobrança; desconto/estorno só caixa ou gerência. No fechamento básico, caixa ou gerente com MFA ajusta item cancelado (decisão de 02/12/2026).
- Pronto (`READY`) registra entrega **presumida** (`AUTO_ASSUMED`), nunca prova física.
- Sem internet, o lançamento é bloqueado: não existe fila offline de pedidos.
- Preços em centavos, snapshot de nome/preço no pedido, idempotência por operação, ledger imutável.
- Fora do escopo: PDV fiscal, TEF, Pix/cartão, estoque, delivery, combos/adicionais, impressão automática.

## 5. Segurança

Padrão permanente: [VERTICE_PADRAO_SEGURANCA_REVENDAS.md](VERTICE_PADRAO_SEGURANCA_REVENDAS.md). Auditoria mais
recente: [ETAPAS_17_18_AUDITORIA_E_PLANO_LIBERACAO_VERTICE.md](ETAPAS_17_18_AUDITORIA_E_PLANO_LIBERACAO_VERTICE.md).

- Tenant sempre do principal autenticado; todas as consultas filtram por `restaurant_id`.
- Sessão da equipe presa ao aparelho (cookie HttpOnly/Strict/Secure); PIN com PBKDF2 + pepper; 5 erros = bloqueio de 15 min.
- MFA da gerência por TOTP com anti-replay, 10 códigos de recuperação, limite 5 provas/15 min. **Sem reset arbitrário** se o MFA for perdido sem códigos.
- CSRF por escopo + conferência de origem em toda mutação; respostas `no-store`, `nosniff`, `DENY`, `no-referrer`.
- WebSocket revalida a sessão a cada evento; equipe recebe só `sync.required`.

Achados não bloqueantes (avaliar antes do comercial): WS revogado fecha só no próximo evento; listas sem paginação
(limites 500/750); Access/WAF e autenticação HTTP/WS remota não comprovados.

## 6. Segredos e variáveis (só nomes; valores nunca no chat nem no Git)

| Onde | Nome | Para quê |
|---|---|---|
| GitHub → Secrets | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Deploy da homologação |
| GitHub → Secrets | `VERTICE_HOMOLOG_BACKUP_API_TOKEN`, `VERTICE_HOMOLOG_BACKUP_PASSPHRASE` | Backup do D1 de homologação |
| GitHub → Variables | `ORQUESTRA_HOMOLOG_DEPLOY_ENABLED` = `true` | Trava geral do deploy |
| Worker `orquestra-homolog` | `ADMIN_ENCRYPTION_KEY`, `CUSTOMER_DATA_KEY`, `STAFF_PIN_PEPPER`, `STAFF_MFA_ENCRYPTION_KEY` (+ opcionais `CF_ANALYTICS_*`) | Criptografia e autenticação |

**Não são mais usadas** (desde este PR): `VERTICE_HOMOLOG_APPROVED_DEPLOY_SHA` e `VERTICE_HOMOLOG_BACKUP_RUN_ID`.
Podem ser apagadas em GitHub → Settings → Secrets and variables → Actions → Variables, sem pressa.

## 7. Como publicar na homologação (uma ação sua)

Antes: rodar backup num PR fixo (#123), avançar uma branch especial, editar duas variáveis e empurrar a homolog.
Agora:

1. **Claude** abre um PR do candidato para `chore/homolog-cloudflare` (qualquer branch do próprio repositório) e confere o CI.
2. **Kaue** aplica a etiqueta **`vertice-backup-homolog`** nesse PR. Essa etiqueta é a sua autorização para aquele SHA exato.
3. O workflow sozinho: espera o CI e o navegador verdes no SHA exato, confere que a homolog avança sem force,
   exporta o D1 de homologação, cifra (TOORUBK1), restaura num D1 local e guarda o artefato por 90 dias. Não publica.
4. O fast-forward da homolog (`git push origin <sha>:refs/heads/chore/homolog-cloudflare`, sem force) é feito pelo
   Claude com o seu ok no chat, ou por você. O resumo do run mostra o comando pronto.
5. O deploy encontra o backup autorizado sozinho e roda os gates (seção 7.1). Validade do backup: 24 h.

### 7.1 O que o deploy verifica antes de publicar

1. Trava `ORQUESTRA_HOMOLOG_DEPLOY_ENABLED`.
2. CI (`ci.yml`) e navegador (`vertice-staff-ui.yml`) verdes no SHA exato (o run mais recente de cada um).
3. Backup autorizado: run do `vertice-backup-homolog.yml` disparado pela etiqueta do `KaueBrunoLopes`, mesmo SHA, até 24 h,
   artefato TOORUBK1 com hash conferido, restauração isolada OK e prefixo contínuo de no mínimo 30 migrações.
4. Repetição completa da bateria de testes, destino exclusivamente de homologação, revisão ainda é a ponta da branch.
5. Migrações só no D1 de homologação, deploy, smoke anônimo e consultas somente leitura (D1, consumo, versões).

Arquivos: `.github/workflows/deploy-homolog.yml`, `.github/workflows/vertice-backup-homolog.yml`,
`scripts/vertice_resolve_backup_evidence.sh`, `scripts/vertice_verify_backup_evidence.py`,
`scripts/vertice_verify_candidate_checks.py`.

**Atenção:** qualquer push em `chore/homolog-cloudflare` dispara o deploy. Mudanças só de documentação também
vão por PR e entram junto da próxima promoção.

## 8. Backup e restauração

- Formato TOORUBK1 (mesmo do Revendas): AES-256-GCM, scrypt, manifesto SHA-256. Scripts `backup-crypto.ts`,
  `restore-check.ts`, `vertice_backup_actions.sh`, `vertice_verify_d1_backup.py`.
- Cada backup prova: integridade SQLite, zero violação de FK, migrações exatas, objetos e colunas do schema,
  decriptação idêntica ao dump e restauração num D1 local descartável. Nunca restaura no banco remoto.
- O CI repete tudo com dados sintéticos (`vertice_backup_synthetic.sh` nos modos `synthetic`, `synthetic-prefix` e
  `synthetic-remote-shape`).
- Para guardar uma cópia independente: baixar o artefato do run e guardar a frase separadamente.
- Limites: o Git não recupera D1, secrets, Access/WAF, Durable Objects nem mídia NFC. O Time Travel do D1 é janela
  móvel, não backup. Detalhes de incidente: [RUNBOOK_OPERACAO_RECUPERACAO_VERTICE.md](RUNBOOK_OPERACAO_RECUPERACAO_VERTICE.md).

## 9. Rollback

- **Funcional (primeira opção):** desligar os módulos do restaurante no Admin. O legado volta a valer.
- **Código:** voltar para a versão anterior do Worker de homologação (lista de versões coletada pelo passo R04 do deploy).
  As migrações são aditivas: o D1 não precisa voltar.
- **Dados:** restaurar o backup TOORUBK1 num banco **separado** e conferir; nunca `time-travel restore` no banco ativo.
- Ainda não ensaiado ao vivo (pendência abaixo).

## 10. Testes

- `npm run typecheck`, `npm test` (283 testes Node), suítes Python em `services/api/test`, prova P7 com Worker + D1 local,
  simulação do piloto (230 verificações), 5 testes de navegador (Chromium, API simulada), gates de backup e Free-first.
- Tudo roda em `ci.yml` a cada push e PR; o navegador roda em todo PR para a homolog.
- Testes locais e sintéticos **não** são prova remota. Status possíveis: implementado, CI aprovado, publicado em
  homolog, testado remotamente, liberado em produção.

## 11. Pendências e próximos passos

### Precisam de você (Kaue)
1. **Decidir** se autoriza preparar a produção/liberação comercial (pergunta em aberto; nada será feito sem o seu sim).
2. **Impressão física** com impressora real, de preferência no primeiro restaurante piloto, antes de ligar Impressão manual para clientes.
3. Confirmar a limpeza de branches e PRs antigos (lista no PR desta revisão).

### Claude consegue fazer (sem você)
1. Preparar o plano de produção (Fase C abaixo) em documento, sem executar.
2. Teste autenticado remoto de HTTP/WebSocket em homologação com dados fictícios, se houver credencial de teste dedicada.
3. Paginação das listas grandes e fechamento imediato do WebSocket revogado (melhorias não bloqueantes).

### Não comprovado remotamente (bloqueia produção)
Cloudflare Access/WAF, WebSocket autenticado e revogação remota, carga real, restauração remota em banco separado,
rollback ao vivo e impressão física.

### Fase C — produção (não autorizada)
Critérios completos em [ETAPAS_17_18](ETAPAS_17_18_AUDITORIA_E_PLANO_LIBERACAO_VERTICE.md#fase-c--liberação-comercial-produção-main--não-autorizada):
Access/WAF em produção sem quebrar NFC/WS, backup de produção com credenciais próprias, plano das migrações 0016–0030
com backup imediatamente antes, teste remoto autenticado, módulos OFF por padrão, monitoramento Free-first e
autorização expressa do Kaue com SHA exato.

## 12. Regras permanentes

- Infraestrutura gratuita; nada contratado sem autorização.
- `main` e produção preservadas; nenhum push em branch que dispare deploy sem autorização.
- Nunca habilitar módulos em restaurante real durante testes; só dados fictícios.
- Nunca pedir senha, chave, PIN ou código MFA pelo chat; não substituir chaves sem diagnóstico.
- Não enfraquecer autenticação, MFA ou permissões; sem reset arbitrário de MFA.
- Não misturar Vértice e Revendas.
- Preservar Blue Gray, modo escuro e responsividade; não redesenhar Admin ou NFC sem autorização.
- Não simular resultados; atualizar este documento a cada avanço.
- Kaue usa Windows/PowerShell: comandos com `npx.cmd`, rodados a partir de `cd $HOME`; gravar secrets por
  `$valor | npx.cmd wrangler secret put NOME --name orquestra-homolog` (colar no painel já gerou caractere inválido).

## 13. Índice de documentos

| Documento | Uso |
|---|---|
| Este arquivo | Estado, arquitetura, operação e próximos passos (vivo) |
| [PROMPT_RETOMADA_VERTICE.md](PROMPT_RETOMADA_VERTICE.md) | Texto curto para iniciar uma conversa nova |
| [VERTICE_DOCUMENTO_MESTRE_APROVADO_2026-11-24.md](VERTICE_DOCUMENTO_MESTRE_APROVADO_2026-11-24.md) | Decisões de produto (congelado) |
| [VERTICE_OPERACAO_INTEGRADA_REQUISITOS.md](VERTICE_OPERACAO_INTEGRADA_REQUISITOS.md) | Requisitos R1–R5 |
| [VERTICE_OPERACAO_INTEGRADA_ESPECIFICACAO_TECNICA_PLANO.md](VERTICE_OPERACAO_INTEGRADA_ESPECIFICACAO_TECNICA_PLANO.md) | Modelos, estados, APIs |
| [VERTICE_OPERACAO_INTEGRADA_PROPOSTA_COMERCIAL_CUSTOS.md](VERTICE_OPERACAO_INTEGRADA_PROPOSTA_COMERCIAL_CUSTOS.md) | Hipóteses de preço (não aprovadas) |
| [VERTICE_PADRAO_SEGURANCA_REVENDAS.md](VERTICE_PADRAO_SEGURANCA_REVENDAS.md) | Padrão de segurança obrigatório |
| [ETAPAS_17_18_AUDITORIA_E_PLANO_LIBERACAO_VERTICE.md](ETAPAS_17_18_AUDITORIA_E_PLANO_LIBERACAO_VERTICE.md) | Auditoria e plano de liberação |
| [RUNBOOK_OPERACAO_RECUPERACAO_VERTICE.md](RUNBOOK_OPERACAO_RECUPERACAO_VERTICE.md) | Incidentes e recuperação |
| [spec_v1_2/](spec_v1_2/) | Especificação original TOORU v1.2 (atendimento NFC) |
| [historico/](historico/) | Relatórios de etapas e pacotes anteriores (só consulta) |
| `ops/launch-evidence42d.json` | Gates de lançamento (`approved:false` até haver evidência) |
| `ops/vertice-pilot-simulation-evidence.json` | Evidência da simulação do piloto |
