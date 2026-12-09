# Arquivo histórico — contexto acumulado até UX21

> Cópia integral do contexto do commit `ee24175ffc0639d701a8fe7c1c3d74e50361e1ad`, preservada para rastreabilidade. Não é fonte do estado atual. Links relativos originais podem ser resolvidos a partir de `docs/` no commit de origem. Consulte [contexto vigente](../CONTEXTO_ATUAL_VERTICE.md). As decisões aprovadas continuam válidas quando não substituídas por decisão posterior.

---

# Vértice — documento único do projeto

> **Leia este arquivo primeiro.** Ele substitui o antigo contexto de 98 KB (guardado em
> [historico/CONTEXTO_VERTICE_ATE_2026-12-03.md](historico/CONTEXTO_VERTICE_ATE_2026-12-03.md)).
> Atualize-o no mesmo PR de qualquer mudança relevante. Evidência verificável e o checkpoint
> mais recente prevalecem sobre registros antigos; decisões de produto aprovadas continuam válidas.

Última revisão: 07/12/2026 (análise de UX e pacotes UX5–UX8: menu em grupos, /equipe em abas, padrão das telas, confirmação Blue Gray, ajustes para configuradores e detalhes do NFC).

---

## 1. Estado atual em uma tabela

| Item | Estado verificado |
|---|---|
| Homologação (`chore/homolog-cloudflare`) | `e540a47` (PR #161, Clube: atender cliente no painel com PIN), publicada pelo deploy [47709083789](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/47709083789) em 06/12/2026. O PR seguinte traz a migração 0036 (quantidade) |
| Produção (`main`) | `9457ade`. Criada em 03/12/2026 pelo proprietário (script da seção 7.2): Worker `vertice-producao` em `https://restaurante.toorusolucoes.com.br`, D1 `vertice-producao-db` (`e784f8aa-5d54-4ee0-b0f3-5711a3335d40`), 30 migrações, 4 chaves e primeiro administrador TOORU. **No ar** desde 03/12/2026. Tudo o que veio depois (PRs #131 em diante, migrações 0031–0035) está **só** na homologação: a `main` não passa de `68dfaec` até existir backup de produção, e só com o OK do proprietário |
| Banco D1 de homologação | 35 migrações aplicadas (0001–0035: Clube 0031, botões/destaque 0032, campanhas 0033, satisfação 0034, fila 0035); 0036 (quantidade nos pedidos rápidos) entra com o PR de 07/12/2026 |
| Último backup real | Run [47708727939](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/47708727939) (etiqueta no PR #161), antes do deploy de `e540a47`, restauração isolada OK |
| Desenvolvimento P0–P7 | Concluído e publicado **só** em homologação |
| Regressão legada (7 testes) | Aprovada pelo proprietário em 02/12/2026 (NFC, chamar garçom, receber/atender, pedir conta, liberar mesa, sincronização entre navegadores, isolamento) |
| Chaves da equipe no Worker homolog | `STAFF_PIN_PEPPER` e `STAFF_MFA_ENCRYPTION_KEY` cadastradas em 02/12/2026. Desde 05/12/2026 só o `STAFF_PIN_PEPPER` é exigido (gerente sem MFA); não remover a chave MFA enquanto existirem fatores antigos no banco |
| **Gerente sem autenticador (05/12/2026)** | Decisão do proprietário: gerente sem MFA, criado pela TOORU no Admin (aba Acessos); o gerente cadastra a equipe no próprio `/equipe`; o `/equipe` mostra só o que está ligado e permitido. PR seguinte ao #134; ver seção 2.2 |
| **Nome exibido (05/12/2026)** | Decisão do proprietário: **Orquestra Restaurante** em todas as telas (abas, rodapés, NFC, privacidade, `/equipe`, notificações), TOORU como marca da empresa. "Vértice" fica só como nome interno |
| **Clube de Benefícios (06/12/2026)** | Módulo `loyalty` com migração aditiva 0031, telas no Admin, `/restaurante`, `/equipe` e NFC. Regras em [VERTICE_CLUBE_BENEFICIOS_2026-12-06.md](VERTICE_CLUBE_BENEFICIOS_2026-12-06.md). Vai para a homologação pelo fluxo normal; **a `main` não deve passar de `68dfaec` enquanto não houver backup de produção** (migração pendente bloqueia o deploy de produção) |
| **Botões do NFC em vidro (06/12/2026)** | Pedido do proprietário: vidro fosco levemente fumê, reflexo no topo, brilho ao tocar e cantos que se transformam (morphing); ícone numa "gota" de vidro que muda de forma devagar. Botão principal tingido com a cor do restaurante, com luminosidade controlada (oklch) para o texto branco seguir legível em cores claras. Só aparência, em `apps/web/src/cliente/clientGlass.css` (também na prévia do Admin); sem animação para quem desliga animações. Revisão no mesmo dia ("ainda se mantém um cinza", "estética mais Apple"): vidro estilo Liquid Glass tingido pela **cor de apoio** (botões e Destaque) e pela **cor principal** (Chamar Garçom), sem véu cinza; texto preto ou branco automático pela luminosidade (oklch). |
| **Menus do NFC com animação (06/12/2026)** | Pedido do proprietário: abrir e fechar os painéis (opções do botão próprio, Solicitações rápidas, Informações, Clube, Cardápio) com animação visível e fluida. Fundo escurece e desfoca, o painel sobe (gaveta no celular, cresce do centro no computador) e os itens entram em cascata; ao fechar, o caminho inverso (`sheetMotion.ts` espera 260 ms antes de remover). Só transform/opacity, em `apps/web/src/cliente/clientMotion.css`; sem animação para quem desliga animações. |
| **Tema da página do cliente por IA (06/12/2026)** | Pedido do proprietário (não gostou do vidro tingido): botão **Personalizar com IA** no Admin (Restaurante > Marca) gera 3 temas a partir da logo, com cores, fonte parecida com a letra da logo (lista fechada do Google Fonts), ícones decorativos (ex.: chamas para hamburgueria), emojis nos botões e na mesa, fundo e animação. Escolher um grava o tema (migração aditiva **0032** `restaurant_client_theme`) e troca as cores principal/apoio. IA: **Workers AI da Cloudflare** (gratuito, binding `[ai]` em `wrangler.homolog.toml`, modelo `@cf/meta/llama-4-scout-17b-16e-instruct`), decisão do proprietário: "Cloudflare agora, Claude depois" (Claude exigiria a dependência `@anthropic-ai/sdk` aprovada e a chave como secret do Worker). A IA só escolhe de listas fechadas; nada de HTML/CSS livre. Limites: 12 gerações por admin/hora e 60 por dia. Produção sem binding de IA (botão aparece indisponível). Código: `services/api/src/clientTheme*.ts`, `routes/clientThemeAdmin.ts`, `apps/web/src/cliente/ClientThemeDecor.tsx`, `clientTheme.css`, `admin/AdminThemeSuggestions.tsx` |
| **Wi-Fi e Informações no fim do NFC (06/12/2026)** | Pedido do proprietário: dois botões de vidro lado a lado no fim da página. Wi-Fi abre um painel com a rede e a senha da rede de visitantes (campo opcional `wifi.password`, até 63 caracteres, em Informações aos clientes) e o botão "Copiar senha"; o navegador não pode conectar o celular ao Wi-Fi sozinho. Informações abre o painel de horários/redes sem repetir o Wi-Fi. Vidro mais translúcido (46% da cor) e desfoque de 40 px. |
| **Botões do NFC em relevo (06/12/2026)** | Pedido do proprietário ("menos transparência, mais 3D, mais elegante"): botões, Destaque da casa e Wi-Fi/Informações quase sólidos na cor do restaurante (cor de apoio; Chamar Garçom na cor principal), luz suave em cima e cor mais funda embaixo, chanfro, sombras em camadas, ícone em moeda clara com relevo; sobe ao passar o dedo e afunda ao tocar. Só CSS (`clientGlass.css`, bloco "Revisão 3"); sem movimento para quem desliga animações. Pílula do logo é da thread Blue Gray. |
| **Chamados inteligentes — E5 (06/12/2026)** | Cada solicitação rápida tem setor (Salão, Bar, Cozinha, Caixa; padrão Salão), prazo de 1 a 60 min (padrão 5) e marca "Urgente", editados em Solicitações rápidas. Garçom = Salão e conta = Caixa, 5 min, sem mudança no fluxo. Fila do /equipe e do painel: atrasados primeiro, depois urgentes, depois conta/garçom/rápidos. /equipe tem filtro por setor guardado no aparelho e contador de atrasados. Opção do botão próprio usa o setor do item. Sem migração (campos no JSON do catálogo); evento em tempo real leva setor/prazo. Escalonamento = marcação "Atrasado X min" e topo da fila (sem SMS/notificação externa). |
| **Cardápio com interesse e campanhas — E6 (06/12/2026)** | Cardápio interno sem pedidos pelo celular: cada produto disponível tem "Tenho interesse", que vira chamado `mp_<produto>` ("Interesse: X") para a equipe. Aba **Campanhas** no painel do restaurante (até 6): título, texto, foto por link HTTPS, dias da semana, horário (fuso do restaurante, minuto final incluso) e mesas opcionais; o NFC mostra até 3 ativas como cartão "SÓ AGORA" com "Quero aproveitar" (chamado `cp_<campanha>`). Sem preço calculado nem cupom: o restaurante aplica no caixa. Contador = pedidos de "Quero aproveitar" do mês, vindos dos chamados já gravados (nada é gravado por visualização). Migração aditiva **0033_vertice_campaigns.sql** (tabela `restaurant_campaigns`, um JSON por restaurante). |
| **Destaque ao rolar (06/12/2026, revisão 3, decisão do Kaue)** | O Destaque e as campanhas ficam no lugar e rolam com a página (nada é escondido). Causa do espaço em branco: o efeito do logo pequeno apagava o bloco inteiro quando o topo dele chegava ao logo. Agora só a faixa que passa por baixo do logo pequeno some, com máscara em degradê (`heroScroll.ts`, `fadeUnderBrand` ignora o bloco). Aviso "Deslize para ver as opções" no rodapé enquanto os botões estão abaixo da dobra. |
| **Pesquisa de satisfação — E7 (06/12/2026)** | Aba **Satisfação** no painel do restaurante: liga/desliga (desligada por padrão) e resumo dos últimos 30 dias (média, notas de 1 a 5, "o que mais gostaram" e "o que pode melhorar"). No NFC, depois de pedir a conta, o agradecimento mostra estrelas de 1 a 5 e até 3 marcadores fixos (Atendimento, Comida, Bebidas, Tempo de espera, Ambiente, Preço); sem texto livre e sem nome. Só responde quem participa de um pedido de conta, uma vez por celular (registro imutável). O botão "Avaliar no Google" continua para todos, qualquer que seja a nota. Migração aditiva **0034_vertice_satisfaction.sql**. |
| **Fila de espera — E7 (06/12/2026)** | Aba **Fila de espera** no painel: abre/fecha (fechada por padrão), QR Code próprio para a porta (gerador sem dependência em `apps/web/src/shared/qr.ts`, conferido com leitor real) com link `/fila/<id>`, copiar e imprimir. Cliente informa nome, quantas pessoas e WhatsApp opcional, vê a posição (atualiza a cada 15 s) e pode sair. Equipe: Chamar (de novo), WhatsApp (wa.me, só se houver telefone), Sentou, Remover. Um celular por vez na fila (cookie HttpOnly), até 100 ativos, limite por IP. Nome e telefone apagados 2 dias depois (painel e cron). Migração aditiva **0035_vertice_waitlist.sql**. |
| **Subgrupos nas opções do botão próprio (06/12/2026)** | Pedido do Kaue: em "Pedir mais uma bebida", cada opção pode ter itens configuráveis (ex.: Cerveja > marcas). Em Solicitações rápidas, cada opção tem uma caixa recolhível "Itens de <opção>" (até 10). Campo `suboptions` no catálogo, alinhado a `options` (sem migração). No NFC, a opção com subgrupo abre a lista dos itens; fechar volta às opções. Chamado `<item>.o<n>.s<m>` com rótulo "Opção: item" para a equipe; setor/prazo do item de origem; o servidor confere a opção e o item no catálogo no instante da gravação. |
| **Indicadores — E8 (06/12/2026)** | Aba **Indicadores** no painel do restaurante, logo abaixo de Mesas e chamados. Período móvel de 24 horas, 7 dias (padrão) ou 30 dias. Sempre: chamados (garçom, conta, rápidos), tempo médio até atender, % atendidos em até 5 min, chamados por hora do dia (gráfico com dica e tabela) e mesas abertas com tempo médio. Só com o módulo ligado: interesse no cardápio (Cardápio digital), campanhas (com campanha cadastrada), satisfação (pesquisa ligada), fila de espera (fila aberta; no máximo 48 h, porque os nomes são apagados em 2 dias) e Clube (membros, novos, pontos dados e resgates, sem lançamentos desfeitos). Rota `GET /api/v1/restaurant/indicators?days=1|7|30`, só leitura e só contagens: nenhum nome, telefone ou mesa. Sem migração e sem gravação por visualização. Corrigido junto: a contagem de interesse da aba Campanhas (E6) falhava no banco por um `ESCAPE` vazio no SQL. |
| **Clube preenchido pela identificação do NFC (06/12/2026)** | Pedido do Kaue: quem já se identificou ao abrir o NFC (nome e WhatsApp) abre o Clube com os dois campos preenchidos e o saldo consultado uma vez. Se ainda não é membro, entrar continua exigindo marcar o aceite do regulamento e tocar em Entrar (finalidade diferente, LGPD). Os dados só voltam para a mesma sessão do celular que se identificou e só com o cadastro de clientes liberado (`CUSTOMER_IDENTITY_LEGAL_APPROVED`). Campo `prefill` no `GET /public/tags/:tag/club`; sem migração. |
| **Revisão geral de layout (06/12/2026)** | Pedido do proprietário depois do print do menu quebrado no celular. Corrigido: (1) menu "Mais seções" do `/restaurante` no celular abria em duas colunas, com "Sair" por cima dos itens e rótulos cortados, por regras antigas de `.sidebar`/`.logout` do `style.css`; agora é uma coluna que rola, com "Sair" no fim (`restaurantBlueGray.css`); (2) ícones gigantes nos botões Copiar link/Imprimir da aba Fila de espera; (3) modo escuro: cartões brancos com texto claro no Cardápio digital e na gerência da equipe do `/equipe`; selo "Atrasado", rótulo do link do Google e "Encerrar" sem contraste; (4) nome do restaurante quase invisível na página pública da fila (sem logo); (5) "Configurações" partido no meio da palavra na barra inferior do celular: o atalho agora se chama **Ajustes** (o menu e o título continuam "Configurações"). (6) no computador, com 14 seções, "Sair" ficava escondido no fim do menu em notebooks (768–900 px de altura): agora só a lista rola, "Sair" fica sempre visível e os itens ficam mais compactos em telas baixas. Nova varredura `scripts/vertice_full_ui_sweep.e2e.mjs` no CI: Worker real sobre SQLite descartável, restaurante fictício com todos os módulos, as 14 abas do `/restaurante` em 360/390/1024/1440 px claro e escuro, `/equipe`, NFC, Clube e fila; falha com erro de JavaScript, resposta 5xx/401/403, rolagem horizontal, menu quebrado, "Sair" fora da tela no computador (também em 1366×768), ícone gigante, palavra partida ou texto com contraste abaixo de 2,6:1. Só CSS e um rótulo; sem migração. |
| **Clube: busca, ficha e mensagens (06/12/2026)** | Pedido do proprietário ("tela do Clube mais funcional"). Na aba Clube de Benefícios do `/restaurante` a lista de clientes vai para o topo, com busca por nome ou parte do WhatsApp e ficha do cliente (saldo, pontos vencendo, histórico). Mensagens pelo WhatsApp do próprio restaurante (Saldo, Pontos vencendo, Recompensas ao alcance) no painel e no `/equipe`, com prévia e link `wa.me`, sem custo e sem texto livre. Detalhes em [VERTICE_CLUBE_BENEFICIOS_2026-12-06.md](VERTICE_CLUBE_BENEFICIOS_2026-12-06.md). Sem migração. |
| **Clube: atender cliente no painel (06/12/2026)** | Botão **Atender cliente** na aba Clube do `/restaurante`: lançar pontos, trocar recompensa e (gerência) desfazer, com o nome e o **PIN individual** de quem atende (regra D3 mantida, mesmo bloqueio por erros do `/equipe`). O PIN vira um passe de 15 minutos só na memória da tela, preso à sessão do painel e revalidado no banco a cada gravação. Detalhes em [VERTICE_CLUBE_BENEFICIOS_2026-12-06.md](VERTICE_CLUBE_BENEFICIOS_2026-12-06.md). Sem migração. |
| **Quantidade, chamados agrupados e link da equipe (07/12/2026)** | Pedidos do proprietário. (1) Nas opções do botão próprio do NFC (ex.: Pedir mais uma bebida > Cerveja > Heineken) o cliente escolhe de 1 a 10 unidades; o pedido chega como "3× Cerveja: Heineken". Pedir de novo o mesmo item, com o chamado ainda pendente na mesa, soma no mesmo chamado (até 99), uma vez por tentativa (idempotência), e o painel recebe o aviso ao vivo (`request.quantity`) com som. Migração aditiva 0036 (`quick_requests.quantity`, padrão 1). Histórico e CSV mostram a quantidade. (2) Painel do restaurante: os pedidos rápidos (itens, opções, interesse no cardápio e campanhas) de uma mesma mesa ficam num card só, com "Atender" por item e "Atender todos"; conta e garçom continuam em cards próprios; o card fica na posição do pedido mais prioritário da mesa. (3) Aba Equipe e aparelhos (e gerência no `/equipe`): "Copiar link" do `/equipe?restaurante=<identificador>`; o link só preenche o restaurante na tela de autorização, o aparelho ainda precisa do código da gerência e cada pessoa do PIN. |
| **Análise de UX e pacotes UX5–UX8 (07/12/2026)** | Pedido do proprietário: análise de UX completa ([Claude Doc](https://claude.ai/artifact/8S58Lo2tFLXNvYPMwFopX1)), aprovada com "pode aplicar"; Campanha e Destaque continuam ANTES dos botões no NFC (item 18 descartado) e sem envio de fotos (item 23 descartado, segue por link). **UX5** (PR #164, publicado na homolog: backup 47737193163, FF f255a20→cb26edc, deploy 47740253883): menu do `/restaurante` em 4 grupos (Turno, Página do cliente, Resultados, Equipe e conta), seção nova "Botões e avaliação" (ordem dos botões do NFC + avaliação Google, fora de Configurações), barra do celular Mesas·Cardápio·Fila·Clube·Mais, cabeçalho do celular em uma linha, `/equipe` em abas Atender/Clube/Gerência. **UX6** (mesmo PR): seções sem cartão de abertura, barra de salvar presa só com alteração pendente, caixas na cor da marca, ajudas sem faixas no escuro, Solicitações rápidas compactas, Histórico com colunas e data, `askConfirm` (`shared/confirmDialog.ts`) no lugar dos 46 `window.confirm` (testes e2e confirmam pelo botão "Confirmar" do diálogo "Confirmação"), textos sem URL/HTTPS/SSID, "Uso da plataforma". **UX7**: Admin com "Recursos deste restaurante" (contratados + sempre incluídos), ações da mesa em "Mais ações", criação de mesas em lote (01…, até 100, pula as existentes), fuso em lista; etiqueta "Contratado com a TOORU" em Cardápio digital/Clube/Equipe; campanhas escolhem mesas por toque; permissões em tabela perfil × permissão (teste `vertice_permissions_ui.e2e.mjs`); entrada do `/equipe` com nomes em botões e teclado numérico; fila pública mostra "espera estimada" (média de quem foi chamado nas últimas 3 h, mínimo 3 chamados, só o número). **UX8** (NFC, ordem mantida): "Conta solicitada" como título e agradecimento abaixo; "Pedir a Conta" espera 5 s no celular e tocar de novo desfaz (servidor inalterado); atalho de categorias preso no cardápio e "Tenho interesse" ao lado do preço; sem a legenda repetida "Solicitar à equipe". Item 8 parcial: "Recarregar" ficou compacto (não removido, porque recarrega o rascunho do editor); os "Atualizar …" de cada bloco do `/equipe` continuam. |
| Piloto (etapas 5–14) | Coberto pela simulação automática `scripts/vertice_pilot_simulation_local.mjs` (227 verificações, no CI) |
| Aceite visual Blue Gray | **Aprovado** pelo proprietário em 03/12/2026 (painel `/restaurante`, claro e escuro). `/equipe` em Blue Gray publicado na homolog em 05/12/2026 (PR #131, backup 47533206295, deploy 47533330894). 05/12/2026: revisão de UX ([VERTICE_UX_REVISAO_E_PLANO_2026-12-05.md](VERTICE_UX_REVISAO_E_PLANO_2026-12-05.md)) PR #133 (UX1) levou o Blue Gray ao Admin, logins, NFC, página inicial e privacidade, **publicado na homolog** em 05/12/2026 (backup 47541474496, deploy 47542147156); UX2/UX3 (configuração guiada no Admin, módulos em cartões, guia da gerência no `/restaurante`) no PR seguinte. Aceite visual pendente |
| Painel `/equipe` após login | Corrigido no PR #131 (seção 2.1), **publicado na homolog** em 05/12/2026; aceite do proprietário pendente |
| Impressão física | **Pendente** (sem impressora). Bloqueia só a liberação comercial do módulo Impressão manual |
| Liberação comercial / produção | **Autorizada pelo proprietário em 03/12/2026** ("publicar"; executar o planejamento até a publicação completa). Impressão manual fica desligada até o teste físico |

## 2. O que é o Vértice

Plataforma SaaS modular da TOORU para restaurantes, exibida aos usuários como **Orquestra Restaurante** (decisão de 05/12/2026), construída sobre o atendimento NFC que já existia
(projeto antigo "Orquestra"). Três interfaces no mesmo domínio (por causa dos cookies):

| Interface | Caminho | Quem usa | Acesso |
|---|---|---|---|
| Cliente NFC | `/t/{publicTagId}` | Cliente na mesa | Placa NFC/QR, sem login |
| Painel do restaurante | `/restaurante` | Restaurante | Login compartilhado (máx. 3 sessões, 24 h) |
| Equipe individual | `/equipe` | Garçom, cozinha, caixa, gerente | Aparelho pareado + PIN (gerente sem MFA desde 05/12/2026) |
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
| Clube de Benefícios | `loyalty` | Pontos, recompensas e resgate com código pelo WhatsApp; exige Equipe individual (06/12/2026) |

Ativar Pedidos/Caixa exige não haver ocupação nem comanda aberta. Desligar Equipe revoga todas as sessões.

**Ordem de ativação (sem ciclo), mostrada no Admin pela "Configuração do restaurante":** mesas → tags → senha →
ativar → Cardápio + Equipe (só exigem o `STAFF_PIN_PEPPER`) → **TOORU cria o gerente no Admin** (aba Acessos: nome,
PIN e código do aparelho) → Pedidos + KDS (exigem um gerente ativo e nenhuma mesa ocupada) → Caixa → Impressão.
O gerente entra no `/equipe` com o PIN e cadastra garçons, cozinha e caixa ali mesmo. O login do restaurante continua
podendo cadastrar a equipe e edita o cardápio sem depender de ninguém conectado no mesmo navegador (05/12/2026).

### 2.1 O que o `/equipe` mostra depois do login (05/12/2026)

| Bloco | Quem vê (permissão) | Depende de |
|---|---|---|
| Equipe (cadastro, PIN, desativar, autorizar e revogar aparelhos) | Gerente (`MANAGE_STAFF`), primeiro bloco da tela | Só o módulo Equipe. `/api/v1/vertice/staff/team`, `/pairings`, `/devices/{id}/revoke` |
| Mesas e chamados + "Marcar como atendido" | `VIEW_TABLES` (garçom, caixa, gerente) | Só o módulo Equipe. `GET /api/v1/vertice/staff/floor` (sem nome/telefone de cliente, tempo real por `sync.required`) e `POST /api/v1/vertice/calls/{id}/attend` |
| Aprovar/cancelar pedidos NFC, lançar pedidos, transferências, conta | Conforme permissões | Pedidos e comandas |
| Fila da cozinha e itens prontos | `VIEW_KDS` / `VIEW_TABLES` | Cozinha digital (KDS) |
| Caixa avançado / impressão | Conforme permissões | Caixa avançado / Impressão manual |
| Permissões, cadeiras e configurações | Gerente | Pedidos (+ KDS/Impressão para as configurações deles) |

**Decisão do proprietário (05/12/2026): o garçom pode marcar o chamado como atendido pelo `/equipe`.** Vale para
"Chamar garçom" e pedidos rápidos; permissão `VIEW_TABLES` revalidada na transação, tenant da sessão, 409 se outro
aparelho já atendeu, nunca libera mesa. Registro: `request_events` com `actor_type='STAFF'` (pedido rápido:
`quick_request_events` como `RESTAURANT`, pois a tabela não aceita outro valor sem migração), `actor_ref` e
`completed_by_session_id` = sessão individual, e linha em `vertice_staff_audit` (`WAITER_CALL_ATTENDED`/`QUICK_REQUEST_ATTENDED`).
Pedido de conta (BILL) e liberar mesa **continuam só no painel do restaurante** (o BILL libera a mesa no legado ou
inicia o fechamento financeiro). Tema: Blue Gray claro/escuro segue o sistema do aparelho e
um botão alterna em memória (sem `localStorage`, por ser aparelho compartilhado).
Com os módulos desligados o restaurante funciona exatamente como o legado.

**Pedido do proprietário (05/12/2026): o `/equipe` não mostra ferramentas indisponíveis.** Cada bloco só aparece com
o módulo ligado **e** a permissão do perfil; não há mais aviso de "ferramentas desligadas". Perfil sem nenhuma tarefa
vê só "Turno iniciado. Nenhuma tarefa para o seu perfil no momento.". Avisos de configuração ficam no Admin.

### 2.2 Gerente sem autenticador, criado pela TOORU (decisão do proprietário, 05/12/2026)

Motivo: o fluxo anterior (gerente cadastrado no `/restaurante`, MFA ativado no `/equipe`, gestão exigindo os dois
painéis no mesmo navegador) ficou confuso no teste do proprietário. Decisão: "vamos fazer sem essa autenticação; quem
vai criar o login do gerente vai ser a TOORU no painel de adm".

- Admin → restaurante → **Acessos → Gerente do restaurante**: criar gerente (nome + PIN de 6–8 dígitos), novo PIN,
  desativar/reativar e gerar o código de uso único do aparelho (exige o módulo Equipe ligado). A TOORU só cria e mantém
  perfis Gerência (`/api/v1/admin/restaurants/{id}/vertice/team|pairings`, sessão admin com MFA + CSRF próprio
  `admin-vertice-team`). Auditoria dupla: `vertice_staff_audit` (ator `SYSTEM`, referência do admin) e `audit_logs`
  (`ADMIN`, ação `VERTICE_STAFF_*`), na mesma transação da mudança.
- Gerente: PIN em aparelho autorizado, **sem segundo fator**. Mantidos: PIN com PBKDF2 + pepper e bloqueio após 5 erros,
  sessão presa ao aparelho, CSRF, isolamento por restaurante, gestão e configuração exclusivas da gerência,
  pagamentos/descontos/estornos só caixa e gerência, autotravamento (não desativa a si nem revoga o próprio aparelho).
- Removidos: exigência de MFA em `canStaffPerform`, `staffWriteGuard`, baixa (`WRITE_OFF`), configurações de pedidos,
  cardápio e prontidão dos módulos (`managerReady` = existe um gerente ativo). As rotas `/api/v1/vertice/staff/mfa/*`
  continuam no código sem efeito sobre permissões (remover numa limpeza futura); nenhuma migração.
- Sem migração de banco: a produção pode receber a mudança pelo fluxo normal.

## 3. Arquitetura

- **Backend:** Cloudflare Worker em TypeScript (`services/api/src`). Rotas em `index.ts`, domínio em `domain/`,
  guardas em `auth/` (CSRF por escopo, MFA da equipe, bloqueio de escrita), tempo real em `hub.ts`.
- **Dados:** Cloudflare D1 (SQLite). Migrações aditivas em `database/migrations` (0001–0030).
- **Tempo real:** Durable Object `RestaurantHub` com WebSocket Hibernation, outbox persistente e Cron de hora em hora.
- **Frontend:** React + TypeScript + Vite (`apps/web/src/{cliente,restaurante,admin,shared}`), servido como assets do Worker.
- **Visual:** tema Blue Gray com modo escuro e responsivo em todas as telas (tokens em `apps/web/src/shared/blueGray.css`, atributo `data-ui="blue-gray"`; `/restaurante` e `/equipe` mantêm os arquivos aprovados). Bordô TOORU `#8B0F14` é a cor de ação; no NFC a cor de ação é a cor principal do restaurante e o tema segue o celular.
- **CI/CD:** GitHub Actions (seção 7). Política Free-first: só planos gratuitos (`ops/free-first-policy.json`).

### Ambientes e recursos

| Ambiente | Worker | D1 | Configuração |
|---|---|---|---|
| Local | `wrangler dev` | D1 local | `services/api/wrangler.toml` (IDs de exemplo) |
| Homologação | `orquestra-homolog` | `orquestra-homolog-db` (`eb3fafcf-c853-40a1-8acb-38b5e9210284`) | `services/api/wrangler.homolog.toml` |
| Produção | `vertice-producao` em `https://restaurante.toorusolucoes.com.br` | `vertice-producao-db` (`e784f8aa-5d54-4ee0-b0f3-5711a3335d40`) | `services/api/wrangler.production.toml` |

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
- Cancelar preparo não perdoa cobrança; desconto/estorno só caixa ou gerência. No fechamento básico, caixa ou gerente ajusta item cancelado (decisão de 02/12/2026).
- Pronto (`READY`) registra entrega **presumida** (`AUTO_ASSUMED`), nunca prova física.
- Sem internet, o lançamento é bloqueado: não existe fila offline de pedidos.
- Preços em centavos, snapshot de nome/preço no pedido, idempotência por operação, ledger imutável.
- Fora do escopo: PDV fiscal, TEF, Pix/cartão, estoque, delivery, combos/adicionais, impressão automática.

## 5. Segurança

Padrão permanente: [VERTICE_PADRAO_SEGURANCA_REVENDAS.md](VERTICE_PADRAO_SEGURANCA_REVENDAS.md). Auditoria mais
recente: [ETAPAS_17_18_AUDITORIA_E_PLANO_LIBERACAO_VERTICE.md](ETAPAS_17_18_AUDITORIA_E_PLANO_LIBERACAO_VERTICE.md).

- Tenant sempre do principal autenticado; todas as consultas filtram por `restaurant_id`.
- Sessão da equipe presa ao aparelho (cookie HttpOnly/Strict/Secure); PIN com PBKDF2 + pepper; 5 erros = bloqueio de 15 min.
- Gerente **sem MFA** desde 05/12/2026 (decisão do proprietário, seção 2.2), criado pela TOORU no Admin. MFA continua obrigatório para o **Admin TOORU**.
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

### 7.2 Produção (`main` → `restaurante.toorusolucoes.com.br`)

Domínio definitivo escolhido pelo proprietário em 03/12/2026. É o endereço gravado nas placas NFC: não pode mudar.

1. A `main` avança por fast-forward até o SHA já publicado e aprovado na homologação.
2. **Criação única (no computador do Kaue, conta Cloudflare logada):** `scripts/vertice_provisionar_producao.mjs`
   cria o D1 `vertice-producao-db` (ou reutiliza, nunca apaga), aplica as migrações, publica o Worker no domínio,
   cria só as chaves que faltam (cópia em `%USERPROFILE%\vertice-producao-chaves.txt` para o cofre), cria o primeiro
   administrador TOORU com TOTP e confere o `/api/v1/health`. No fim imprime o ID do D1 (não é segredo).
3. O ID do D1 entra em `wrangler.production.toml` por PR. A partir daí, cada push na `main` dispara
   `.github/workflows/deploy-producao.yml`: CI do SHA exato, **bloqueio se houver migração pendente**, deploy e smoke.
4. Migração nova em produção exige backup do D1 de produção antes (ainda a implementar; até lá o workflow bloqueia).
5. Restaurantes reais: módulos desligados por padrão; Impressão manual só depois do teste físico.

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

- `npm run typecheck`, `npm test` (361 testes Node), suítes Python em `services/api/test`, prova P7 com Worker + D1 local,
  simulação do piloto (227 verificações), 13 testes de navegador (Chromium, API simulada) e a varredura completa
  `vertice_full_ui_sweep.e2e.mjs` (Worker real + SQLite descartável, todas as telas, claro e escuro), gates de backup e Free-first.
- Os testes de navegador precisam do Vite em `127.0.0.1:4173` (`npm exec -w apps/web -- vite --host 127.0.0.1 --port 4173 --strictPort`).
- Tudo roda em `ci.yml` a cada push e PR; o navegador roda em todo PR para a homolog.
- Testes locais e sintéticos **não** são prova remota. Status possíveis: implementado, CI aprovado, publicado em
  homolog, testado remotamente, liberado em produção.

## 11. Pendências e próximos passos

### Precisam de você (Kaue)
0. Clube de Benefícios: testar na homologação (cadastro de clientes liberado lá em 06/12/2026 por `CUSTOMER_IDENTITY_LEGAL_APPROVED` em `wrangler.homolog.toml`; produção segue travada).
1. Guardar as chaves de `vertice-producao-chaves.txt` no cofre de senhas e apagar o arquivo.
2. **Impressão física** com impressora real, de preferência no primeiro restaurante piloto, antes de ligar Impressão manual para clientes.
3. Branches antigas: arquivadas em tags `archive/*` e apagadas em 03/12/2026 (resta apagar `integration/vertice-pos-homolog-backup-2026-12-02`, sem uso desde o PR #127).

### Claude consegue fazer (sem você)
0. Plano de UX de 05/12/2026: publicar UX1 (Blue Gray em tudo), UX2 (configuração guiada no Admin) e UX3 (guia da equipe no `/restaurante`) na homolog e levar à `main` depois da validação visual do proprietário.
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

### UX9 — Central de Operações (candidato isolado, 07/12/2026)
- Nova seção no painel do restaurante e atalho na tela de mesas, apenas com Equipe habilitada. Áreas: salão, comandas, cozinha, caixa, Clube, impressão e gerência, conforme módulos contratados.
- Link contextual para /equipe em outra aba; o pareamento, PIN, sessão e auditoria atuais permanecem. A lista contextual é filtrada no servidor por permissões efetivas e restaurante do aparelho; o login contextual confere a autorização novamente. Sessão individual já válida pode continuar apenas se autorizada para a área; caso contrário, encerrar o turno e escolher outro funcionário.
- Nenhuma migração ou credencial nova. Sem mudança de produção; aguardar CI, backup autorizado e publicação em homologação. O proprietário deve ser consultado antes da promoção para produção.
 
### Preflight de produção e perfil Tomschef (07/12/2026)
Autorizado iniciar o lançamento, preservando o perfil Tomschef. O workflow `vertice-production-preflight.yml` é somente leitura remota: usa backup autorizado de homologação do UX9, extrai perfil com allowlist e cifra; exporta D1 de produção com credenciais exclusivas, comprova restore local, ensaia migrações offline e verifica destino. Não escreve dados, não ativa módulos, não altera main. Segredos de produção exigidos: VERTICE_PRODUCTION_BACKUP_API_TOKEN e VERTICE_PRODUCTION_BACKUP_PASSPHRASE (20+ caracteres). Não copiar PINs, sessões, dados pessoais, histórico ou identificadores públicos NFC; mapear mesas/categorias ao importar, preservar tags existentes e respeitar gates legais e de equipe. Importação e migração reais só após evidência positiva e plano de execução; backup de produção deve ser recente e revalidado imediatamente antes da escrita.

## 12. Regras permanentes

- Infraestrutura gratuita; nada contratado sem autorização.
- `main` e produção preservadas; nenhum push em branch que dispare deploy sem autorização.
- Nunca habilitar módulos em restaurante real durante testes; só dados fictícios.
- Nunca pedir senha, chave, PIN ou código MFA pelo chat; não substituir chaves sem diagnóstico.
- Não enfraquecer autenticação, MFA do Admin TOORU ou permissões; sem reset arbitrário de MFA. Exceção decidida pelo proprietário em 05/12/2026: gerente do restaurante sem MFA (seção 2.2).
- Não misturar Vértice e Revendas.
- Preservar Blue Gray, modo escuro e responsividade. Redesenho do Admin, logins e NFC autorizado em 05/12/2026 dentro do plano de UX; fora dele, pedir autorização.
- Não simular resultados; atualizar este documento a cada avanço.
- Kaue usa Windows/PowerShell: comandos com `npx.cmd`, rodados a partir de `cd $HOME`; gravar secrets por
  `$valor | npx.cmd wrangler secret put NOME --name orquestra-homolog` (colar no painel já gerou caractere inválido).

## 13. Índice de documentos

| Documento | Uso |
|---|---|
| Este arquivo | Estado, arquitetura, operação e próximos passos (vivo) |
| [VERTICE_CLUBE_BENEFICIOS_2026-12-06.md](VERTICE_CLUBE_BENEFICIOS_2026-12-06.md) | Clube de Benefícios: regras decididas e onde fica |
| [VERTICE_UX_REVISAO_E_PLANO_2026-12-05.md](VERTICE_UX_REVISAO_E_PLANO_2026-12-05.md) | Revisão de UX, jornadas e plano UX1–UX4 |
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

### Release produção — perfil novo Tomschef (07/12/2026)
Preflight confirmado: 30→36 migrações em SQLite, destino Tomschef inexistente, perfil cifrado com nove seções, uma recompensa, uma mesa. Release isolado: importação por allowlist e IDs novos, ensaio local, backup fresco e gate do SHA exato; produção permanece suspensa para o novo restaurante até criar senha operacional pelo Admin e ativar. Módulos dependentes de equipe, Clube ativo e identificação de clientes não são habilitados automaticamente; não copiar credenciais ou IDs NFC de homologação. Após o release confirmar migrações e readback, promover o SHA exato por fast-forward e conferir deploy/smoke.

### UX10 — Comandas e Cardápio digital (07/12/2026)
Candidato baseado na produção publicada: Mesas separadas de Comandas, atalho para a mesa ocupada, cartões por cadeira/coletivo, consulta de consumo bruto ativo restrita ao funcionário autorizado e restaurante, avisos para configuração, catálogo vazio e mesa livre. Cardápio com área independente de cadastro/edição, busca, cartões compactos e paginação de 12 itens. Sem migração, sem alterar regras de pagamentos/NFC ou autorizações. Publicar somente após gates do SHA exato e backup homolog.

### UX11 — Garçom: Mesas e chamados / Lançamentos (07/12/2026)
Abas independentes no painel individual do garçom, inclusive nos atalhos de salão/comandas quando permitidos. Atalho de mesa mantém a sessão e o pedido em edição, bloqueando troca de mesa com itens pendentes. Lançamento por categoria real do cardápio, busca sem acentos e seleção rápida de produtos. Sem alteração de permissões, NFC, preços ou migrações. Validação no SHA exato antes de promover.

### UX12–13 — Cozinha e Caixa (07/12/2026)
KDS horizontal por rodada/setor, cartões com detalhes abertos por padrão, modo compacto e tela cheia, prioridade por minutos (6/11/16), filtros e notas. Caixa visual, recebimentos e indicadores de 24h/7/30d, quitação integral com fechamento no mesmo batch, sem exigir BILL NFC; produção pendente mantém mesa ocupada. Clube integrado após fechamento com valor confirmado no servidor e referência única por comanda (módulo ativo, cliente opcional). Sem migração. Registros externos, não PDV fiscal. Testar SHA exato.

### UX14 — Quantidade individual, KDS imersivo, Clube antes da quitação (07/12/2026)
Quantidade independente por opção/subopção, reset somente do item enviado. KDS fullscreen dedicado à grade, saída acessível, alertas/retry preservados e fallback CSS. Caixa avançado: Clube aparece antes e depois da quitação, consulta por WhatsApp ou membros identificados na ocupação (seleção explícita se múltiplos), saldo e prévia por valor/visita, crédito somente após quitação e confirmação explícita, referência única. Sem migração; testar SHA exato.

### UX15 — Estação de caixa para computador (07/12/2026)
Painel dedicado sem limite de largura, quatro áreas lado a lado (fila, consumo, recebimento, Clube) em desktop amplo, rolagem independente e adaptação responsiva. Filtros por status e mesa, consumo por cadeira/coletivo, atalhos de meio de pagamento, cálculo local de troco opcional, saldo projetado, avisos de produção/cancelamentos e consulta às últimas 100 comandas encerradas nas últimas 24 horas (somente leitura e por tenant). Pagamento externo, quitação, regras de autorização e idempotência preservados. Não cria gaveta/turno financeiro ou PDV fiscal. Sem migração; validar SHA antes da promoção.

- UX15: primeiro navegador reprovou overflow horizontal 1440×900. Cabeçalho tinha margem negativa de 16px com padding de 12px na shell desktop; alinhados, sem esconder overflow global. Regressão ampliada para 1440, 1280, 1024, 900 e 393px com diagnóstico dos elementos fora da viewport. Nova CI obrigatória.

### UX16 — Central de Operações apenas no menu lateral (07/12/2026)
Removido exclusivamente o card duplicado de Mesas e chamados no painel do restaurante. Entrada no menu lateral, módulos contratados e tela da Central preservados. Varredura de UI verifica ausência do card e funcionamento dos atalhos da Central em desktop e mobile. Sem migração.

### UX16 — Paridade funcional de produção (07/12/2026)
Proprietário solicitou explicitamente liberar a identificação de clientes e o Clube, e manter produção funcionalmente equivalente à homologação. Configuração versionada inclui CUSTOMER_IDENTITY_LEGAL_APPROVED=true e binding Workers AI AI; preserva chave de dados, configurações individuais, permissões, consentimento e retenção existentes. Não constitui parecer jurídico. Gate estático compara todos os campos dos dois TOML exceto destinos e identificadores que devem permanecer isolados. Secrets não são copiados nem girados. Analytics opcional exige credencial própria; não confirmado em produção. Validar no Worker publicado e nos painéis autenticados antes de declarar conclusão comercial. Sem migrações. Inclui remoção do card duplicado UX16.

### UX16 — Capa NFC mobile (07/12/2026)
Imagem real object-fit:cover, camada fixa zero e prévia compartilhada. Mantém altura estável, véu de 40%, tema, botões e atendimento. Uma nova tentativa em erro; fallback de cor se imagem indisponível. Regressão de pintura real por captura em Chromium Android, WebKit iPhone, Firefox estreito e desktop. Causa específica não reproduzida no aparelho; teste físico necessário. Sem migração ou mudança de URL de placa.

### UX17 — Tipo de cardápio público por restaurante (07/12/2026)
Admin > Marca, cardápio e boas-vindas: externo, Orquestra, ambos ou desativado. AUTO preserva comportamento anterior até escolha explícita. Migração aditiva 0037; não altera módulos internos, URLs NFC ou links salvos. API pública filtra disponibilidade e endpoint de catálogo. Externo/ambos exige link HTTPS; nativo aparece somente se módulo habilitado. Produção exige backup próprio e aplicação da migração antes do deploy; não reexecutar importação Tomschef.

### UX18 — Performance pública mobile
Medição do build UX17 (deploy 47962215365): JS 723,46 kB / gzip 210,40 kB; CSS 366,68 kB / gzip 59,89 kB. Bootstrap por rota carrega somente módulos públicos no NFC/QR e inicia GET de metadados em paralelo; POST /open continua condicionado à página visível e GET de status mantém o bloqueio dos chamados. Sem cache de dados, alterações de schema, CSP, aparência, imagens ou regras de acesso. Capa recebe prioridade alta; atualização idêntica não rerenderiza tema, e scroll agrupa leituras antes das escritas. Gate de tamanho e suite de navegador sobre build real (Vite preview). Latência de aparelho/rede e peso das imagens externas requerem medição em dispositivo real; não prometer tempo absoluto.

UX18 revisão: primeiro build público medido 107186 bytes gzip JS + 35594 CSS (142780 total, ~47% abaixo da UX17). CI geral passou; cardápios passaram no build real, mas o teste de capa com CDN externa bloqueada expirou. Retirada a dependência @import de fontes externas do CSS de chunks; fonte preservada via link independente e diagnóstico de rede no teste. Revalidar antes de promover.

### UX20 — Abertura sincronizada da página pública (08/12/2026)
Candidato independente da SEC01, baseado na UX18. Substitui a proposta UX19 de exposição progressiva (PR #176, não publicado no momento da criação). Prompt completo em `docs/PROMPT_UX20.md`. Bootstrap apresenta splash neutro; metadados públicos determinam logo/nome/cor. Página real montada invisível e inerte até finalizar abertura, estado de chamados, rápidos e identificação, mídia decodificada e fontes. Janela mínima de 450 ms; fallback visual após 5 s, sem inserir mídia pendente posteriormente; após 12 s em conexão lenta oferecer retry, sem liberar sessão por timeout. Mantém a API no-store, permissões, comportamento de abertura em página visível, URLs, limites e idempotência. Cardápio e Clube mantêm consultas internas sob demanda. Sem migração. Testes com gate de consultas e capa, erro, timeout e fallback nos quatro perfis de navegador. Não afirmar redução de latência sem medição física; publicação condicionada aos gates do SHA exato e homologação. Se SEC01 avançar antes, integrar e retestar o candidato combinado em novo SHA antes da promoção.

### UX21 — Menus internos imediatos (08/12/2026)
Base UX20 `3400b80`. A pedido do proprietário, retirar animações de abertura/fechamento dos menus internos, cascata dos itens e blur animado (antes painel 0,50–0,52 s + cascata, saída 260 ms). Fechamento síncrono, superfície sólida, decoração da página pausada enquanto diálogo aberto, índice Set para pendências de solicitações rápidas. Mantém splash UX20, conteúdo, feedback, foco/teclado, quantidades, subgrupos, APIs, permissões, no-store, idempotência e regras operacionais. Cardápio e Clube continuam consultando dados sob demanda. Testes de regressão com animações do aparelho habilitadas, navegação de bebidas/subgrupos, quantidade sem POST e propriedades CSS sem atraso. Sem migração, nenhuma alteração do backend; ganho real em aparelho físico ainda não medido. Candidato separado da SEC01, homologar com CI/navegador e backup do SHA exato antes da produção.
