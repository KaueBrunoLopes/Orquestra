# Bateria de testes — 06/12/2026

Pedido do proprietário: depois das etapas E5–E8, rodar testes internos e virtualizados de todas as funções e
interações, registrar o que passou e o que falhou e mandar as falhas para quem cuida. Só dados fictícios
(restaurante "Cantina Teste Alfa", domínios `.example`). Nenhum restaurante real, nenhuma alteração em produção.

## Resumo

| Rodada | Código | Resultado |
|---|---|---|
| 1 | `93e79e3` (Destaque + satisfação) | CI local 58/58, 340 testes Node, 9 e2e: tudo aprovado |
| 2 | `6479410` (fila + subgrupos) | CI local 58/58: aprovado |
| 3 | `3f357fe` (E8 indicadores) | CI local 58/58, 355 testes Node, 12 e2e, ponta a ponta 33/33; varredura visual achou 3 defeitos (abaixo) |
| 4 | `bcc4f31` (correção de layout, PR #159, deploy [47705240961](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/47705240961)) | CI local 57/58 (simulação do piloto falhou uma vez, defeito do teste, corrigido abaixo), 13 e2e, ponta a ponta 33/33, varredura visual 156 telas sem problema; os 3 defeitos de layout conferidos como corrigidos |
| **Final** | **`d42c6ee`** (busca e ficha do Clube, deploy [47707334949](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/47707334949)) + correção da simulação deste PR | **CI local 58/58**, **356 testes Node**, **13 e2e**, **ponta a ponta 33/33**, **varredura visual 156 telas sem problema e sem erro de console/5xx** |

"CI local" = todos os passos `run:` do job `quality` de `.github/workflows/ci.yml`, executados um a um nesta máquina
(exceto `npm ci` e `npm audit`), inclusive suítes Python, gates de backup TOORUBK1, prova P7, simulação do piloto
(227 verificações) e `finish_42d.mjs --ci`. "e2e" = todos os `scripts/*.e2e.mjs` com o Vite em `127.0.0.1:4173`
(Playwright 1.63 local; o CI usa 1.65.1).

## Teste novo: ponta a ponta sem API simulada

`node scripts/vertice_fullstack_local.mjs [--out <pasta>] [--port 8799]` (depois de `npm run build -w apps/web`).
Sobe o **Worker real** (`wrangler dev --local`) com **D1 local vazio + todas as migrações** e a SPA compilada,
provisiona um admin TOORU fictício com TOTP (`scripts/provision-admin.mjs`) e dirige o Chromium. Não usa a Cloudflare
remota nem rede externa. Evidências (JSON e capturas) ficam na pasta de saída. Não está no CI (custo de minutos);
rodar antes de publicações grandes.

**Fluxo (`scripts/fullstack/flow.e2e.mjs`), 33 etapas, todas aprovadas em `bcc4f31`:**
Admin com senha + TOTP → cadastrar restaurante → 2 mesas e 2 tags → senha do restaurante, gerente e ativação →
todas as abas → ligar Cardápio, Equipe e Clube (motivo auditado) → código do aparelho do gerente;
Restaurante: login com a senha gerada, todas as seções no computador e no celular 390 px escuro, ligar "Água",
criar campanha ativa, ligar satisfação, abrir fila e obter o link/QR;
NFC (celular): abrir a mesa, campanha visível e "Quero aproveitar" virando chamado, Chamar Garçom, Água e Pedir a
Conta chegando ao painel em tempo real, painel atendendo, pesquisa de satisfação (5 estrelas) e resposta na aba
Satisfação, conta atendida liberando a mesa, nova leitura da tag reabrindo a mesa;
Fila: cliente entra pelo link, painel chama, cliente vê "Sua mesa está pronta!", painel marca Sentou;
Indicadores com os números do teste; Equipe: pareamento por código, PIN do gerente, cadastro de garçom, todas as
seções; Admin recusa ligar Pedidos com mesa ocupada; "Liberar todas as mesas"; Admin liga Pedidos + KDS + Caixa +
Impressão; Equipe mostra as novas seções.

**Varredura visual (`scripts/fullstack/visual.e2e.mjs`):** Admin (gestão, analytics, configurações e as 5 abas do
restaurante), todas as seções do `/restaurante` mais o menu "Mais seções" aberto (topo e fim), `/equipe`, NFC
(início, rolado, Cardápio, Solicitações rápidas, Clube), fila pública e página inicial, em **360 escuro, 390 claro,
390 escuro, 1440 claro e 1440 escuro** (painéis com tema próprio têm o modo escuro ligado pelo botão). Falha com
rolagem horizontal da página, rolagem horizontal interna fora de tabelas/abas, elemento fora da tela, botões
sobrepostos visíveis, erro de JavaScript ou resposta 5xx. A thread da expansão incluiu no CI a varredura
complementar `scripts/vertice_full_ui_sweep.e2e.mjs` (PR #159).

## Falhas encontradas e destino

| # | Onde | Falha | Situação |
|---|---|---|---|
| 1 | `/restaurante`, celular | Menu "Mais seções" com rolagem lateral de 130–145 px, rótulos cortados, "Sair" sobre o botão de recolher, rodapé vazando (relatado também pelo proprietário com print) | Enviado à thread da expansão; **corrigido no PR #159** e conferido em `bcc4f31` |
| 2 | `/fila/<id>` sem logo | Nome do restaurante vermelho-escuro sobre fundo vermelho, quase invisível | Enviado; **corrigido no PR #159**, conferido |
| 3 | Barra inferior do celular | "Configurações" partido no meio da palavra | Enviado; **corrigido no PR #159** (atalho "Ajustes"), conferido |
| 4 | `GET /api/v1/restaurant/campaigns` | 500 na homologação (`ESCAPE` vazio no SQL), achado pela thread da expansão | Corrigido no PR #158; não se reproduz em `3f357fe`/`bcc4f31` |
| 5 | `scripts/vertice_pilot_simulation_local.mjs` | Falha intermitente "Preço do item preservado após transferências (esperado 4990, obtido 990)": na corrida de duas rodadas, quando a da Massa vencia, não existia o prato de R$ 49,90 e o teste escolhia outro item. Defeito do teste, não do sistema | **Corrigido neste PR**: as duas rodadas da corrida levam o mesmo prato; 4 de 4 execuções aprovadas |

Observações sem defeito: campanha nova nasce desligada (marcar "Ativa"); pesquisa de satisfação nasce desligada;
a fila pública consulta a cada 15 s (o cliente vê a chamada em até 15 s); com Pedidos ligado a mesa só é liberada
pelo caixa da Equipe. As abas do Admin rolam na horizontal no celular, de propósito (Admin é de uso no computador).

## Homologação remota

Este ambiente não alcança `orquestra-homolog.kauenegeko.workers.dev` (proxy de saída). O smoke remoto vem do próprio
deploy: em [47698838434](https://github.com/KaueBrunoLopes/Orquestra/actions/runs/47698838434) (`3f357fe`) as 5
rotas responderam `302 | edge-protected` e a sonda D1 somente leitura deu `PASS`. Isso prova a borda e o banco, não
o login interno. Continua **não comprovado remotamente**: Access/WAF, WebSocket autenticado e revogação, carga real,
restauração remota e rollback ao vivo, além da impressão física.
