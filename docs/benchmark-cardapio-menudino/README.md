# Benchmark MenuDino — proposta de evolução do Orquestra Restaurante

**Data:** 08/12/2026 | **Status:** estudo, não aprovado para implantação | **Base auditada:** [homologação no SHA 3c27af3](https://github.com/KaueBrunoLopes/Orquestra/commit/3c27af3e171833b2b510b35b9068d0642400f4d3).
**Alvo:** https://tomschef.menudino.com/?localmode=on

## 1. Resumo executivo e qualidade da evidência
O objetivo é alcançar equivalência de experiência e densidade de catálogo com o MenuDino, não copiar código, marca, fotografias ou conteúdo comercial de terceiros. Recriar componentes próprios, com identidade de cada restaurante. Priorizar consulta presencial e preservar o atendimento NFC. O endereço alvo retornou somente título “Tom´s Chef Street Food - Cardápio Tom´s Chef Street Food Três Lagoas” e iframe do Google Tag Manager na extração web; não foi possível renderizar a SPA, inspecionar DOM/CSS, interagir, medir fontes, cores, espaçamentos, produtos, horários, modo escuro ou capturar telas desse estabelecimento. A rede do ambiente local também não resolveu o host. Não houve pedidos, login, rastreamento privado ou teste de carga no concorrente. Portanto esta é uma especificação preliminar completa de implementação, não uma perícia pixel a pixel do Tom's Chef.
Legenda: **O** = observado em material visual público do MenuDino; **D** = documentado pelo fornecedor; **R** = confirmado no código Orquestra auditado; **P** = proposta, não comprovada no alvo. Nenhum recurso O/D é automaticamente confirmado no Tom's Chef.
A referência oficial distingue QR de mesa para visualização e delivery com pedidos; não confundir o parâmetro localmode=on com autorização para escrever no Orquestra. [S1], [S2].

## 2. Anatomia visual e navegação
| Área | Evidência | Tradução para Orquestra |
|---|---|---|
| Topo | O: menu hambúrguer à esquerda, busca à direita, logo circular, nome, status e link de informações em captura oficial genérica | Barra compacta com voltar para NFC, busca, logo e nome, mesa somente quando validada; status se dado confiável; informações opcionais |
| Capa | O: material promocional mais antigo mostra capa atrás do logo; screenshot oficial de layout recente mostra cabeçalho branco compacto | Não impor capa; configuração opcional com limite de altura; evitar hero que consome a primeira dobra |
| Navegação | O: faixa horizontal rolável, botão de lista de categorias, sublinhado ativo | Sticky abaixo da barra, scroll-spy, rolar para âncora, menu de categorias em sheet, teclado e foco |
| Destaques | O/D: cards compactos com fotos quadradas e preços; até cinco itens segundo ajuda oficial | Carrossel opcional sem rotação automática; esconder se vazio; não duplicar registros |
| Seções | O: títulos de categorias com chevron, linhas separadas por divisores | Título com contagem opcional; recolher/expandir com aria-expanded, preservar estado; busca reabre se necessário |
| Produto | O: captura oficial atual mostra foto à esquerda, título/descrição/preço à direita; imagem de 2024 mostra foto à direita | Padrão inicial foto à esquerda no mobile, lado único por restaurante se necessário; desktop 2 colunas de linhas compactas |
| Tipografia | O: sans-serif, hierarquia clara, preço destacado; fonte exata desconhecida | Fonte legível da allowlist existente ou sistema; não usar fontes decorativas no corpo |
| Produto detalhe | O: foto ampla, voltar, título, descrição, seleção de opções; controles de quantidade/CTA no delivery | Tela própria dentro do cardápio, mantendo scroll e foco ao voltar; consulta não exibe compra; pedidos habilitados usam contexto real |
| Sacola | O/D: linhas, quantidades, complementos, remover, subtotal, CTA fixo no delivery | Sacola só se pedidos autorizados. Não mostrar cupom, frete ou checkout de delivery por padrão |
| Temas | O/D: modo escuro e personalização de marca | Usar tema existente; contraste verificado; modo escuro sem alterar preço/estado/ações |
| Promoção | O/D: preço riscado e novo valor; diferentes tipos de desconto | Apenas quando preço promocional for validado pelo servidor, fase posterior |
| Informações | O: status e ver mais; D: identidade configurável | Logo, nome, horários e informações já existentes, sem inventar disponibilidade |
| Desktop | O: material externo mostra catálogo centralizado e duas colunas | Limite de largura 1120px, 2 colunas de linhas; leitura também em tablet |
Fontes [S2]–[S7] e [V1]–[V5]. As variantes de diferentes anos não provam configuração do alvo.

## 3. Inventário de funcionalidades (consulta vs operação)
| Recurso | MenuDino evidência | Orquestra R / encaminhamento |
|---|---|---|
| Link/QR | D consulta e delivery separados | NFC/QR atual, sem mudar public tag |
| Produtos e categorias | O/D | Existe; reutilizar posição, visibilidade e preço |
| Produto esgotado | D seleção de itens disponíveis | Existe SOLD_OUT; visível, sem CTA de pedido |
| Busca | O ícone de lupa | Ausente no catálogo público inspecionado; implementar busca local nome/descrição/categoria, sem acentos |
| Categorias sticky | O | Chips sticky já existem; adicionar active state, scroll-spy e lista |
| Recolhimento | O chevron | Proposta; não observado comportamento ao toque |
| Detalhe de produto | O/D | Ausente no catálogo público inspecionado; implementar leitura, fallback de foto |
| Interesse presencial | Não confirmado no alvo | Existe Tenho interesse com mp_ + id; não gera pedido financeiro; preservar bloqueios |
| Quantidade, cadeira e observações | O/D quantidade/observação no delivery | OrderComposer já suporta quantidade 1–99, cadeira, nota até 160 e 50 linhas |
| Sacola e envio | O/D delivery | Existe compositor com contexto, total estimado e confirmação; melhorar UI sem duplicar motor |
| Complementos/perguntas obrigatórias | O/D delivery | Não consta no modelo de produto ou payload de pedido auditados; fase separada com grupos/min/max/validação servidor |
| Variações/tamanhos | D | Não consta no contrato de catálogo auditado; adiar ou representar itens separados de modo explícito |
| Destaques | D até cinco itens | Não consta no payload auditado; extensão opt-in |
| Promoções, cupom | D | Não consta no payload auditado; não simular descontos na UI |
| Fidelidade | D cashback/pontos | Reusar clube existente quando ativo; não inventar taxa de pontos |
| Checkout, frete, localização, pagamento online, retirada, login e repetir pedido | D delivery | Fora do escopo presencial; não adicionar sem decisão comercial/técnica |
| Painel de configuração | D publicação pelo Consumer | Editor nativo existe; salvamento imediato, busca, categoria, foto por URL, esgotado/arquivado |
| Integração PDV externo | D Consumer | Não presumir integração com PDV de terceiros; avaliar isoladamente |
| Acessibilidade e estados de erro | P | Preservar foco, ESC, retry, offline, mensagem de catálogo vazio, navegação assistiva |

## 4. Auditoria de arquitetura Orquestra (R)
Base: SHA acima, não é certificação do deploy produtivo.
- `apps/web/src/cliente/VerticePublicMenu.tsx`: diálogo, GET catálogo, foco/ESC, agrupamento por categoria, chips sticky, preço BRL, foto lazy, esgotado e interesse, OrderComposer, impede fechar durante envio pendente. Ainda não tem busca pública, estado ativo de categoria, detalhe de produto ou destaque.
- `apps/web/src/cliente/VerticePublicMenu.css`: overlay central max 840px, mobile bottom sheet de até 96dvh, cards de foto 16:9 acima do texto e 1 coluna no mobile; fundo creme e cores bordô fixas em várias regras. Essa composição é o principal delta para a lista compacta. Migrar para tokens de tema, sem mudar CSS global.
- `apps/web/src/restaurante/VerticeMenuEditor.tsx`: CRUD por categoria, posição, visibilidade, edição, preço em centavos, URL HTTPS, disponibilidade, arquivamento e busca/paginação. Não exigir recadastro.
- `services/api/src/verticeCatalogRoutes.ts`: GET /api/v1/public/tags/:tag/vertice/menu valida tag/mesa/restaurante ativos, módulo e modo público; consulta tenant, categorias visíveis, exclui arquivados, ordena por posição, LIMIT 150 categorias/750 produtos. Mutação privada usa sessão/CSRF/revision, auditoria e evento.
- `services/api/src/publicMenuMode.ts` e migration 0037: AUTO, EXTERNAL, NATIVE, BOTH, OFF. Não remover link externo nem reabilitar recurso desligado.
- `database/migrations/0016_vertice_catalog_p0.sql`: tabelas vertice_restaurant_modules, vertice_menu_categories, vertice_menu_products; tenant/FK composta, disponibilidade, price_cents, revision. Orders depende de menu; KDS/billing dependem de orders.
- `apps/web/src/shared/OrderComposer.tsx`: contexto /context autoriza ação, occupancyRef, expectedVersion, CSRF, chave de idempotência, revisão por produto, proteção de duplo clique, reenvio da mesma operação em incerteza, limpa rascunho quando ocupação muda. Não desmontar componente durante navegação interna nem alterar contrato sem testes de regressão; separar estado/visual ou criar controlador compartilhado após revisão.
- `services/api/src/clientTheme.ts`: lista fechada de fontes/estilos/cores, sanitização de tema; não aceitar HTML/CSS arbitrários. A captura de fixture em `scripts/vertice_public_menu_mode_ui.e2e.mjs` já inclui logoUrl, coverUrl, primaryColor, accentColor, guestInfo, buttonOrder. Passar dados de branding do pai existente em vez de nova consulta.
- Testes existentes relevantes: scripts/vertice_public_menu_mode_ui.e2e.mjs, services/api/test/public_menu_mode.test.ts, public_menu_mode_sql_test.py, vertice_p0_p1_catalog.test.ts e vertice_p0_p1_catalog_sql_test.py. Executar suites adicionais de pedido, ocupação, KDS, conta e chamados localizadas na fase de implementação.
- Cloudflare Workers/D1/R2: manter dev/homolog/prod separados; nenhum novo serviço necessário na primeira fase. Não confundir auditoria de fontes com validação de runtime.

## 5. Design system proposto (valores alvo, não medidas do concorrente)
Mobile-first 360–430 CSS px; 320 como mínimo de stress; tablet 768, desktop 1024/1440. Tela de cardápio ocupa viewport, ou overlay fullscreen dentro do fluxo NFC preservando retorno, scroll e histórico. Barra 56px, identidade compacta 92–116px, navegação de categorias 48px sticky. Margem horizontal 16px, gap 12px, escala 4/8/12/16/24/32. Título restaurante 20–22px/700, categoria 19–20/700, produto 15–16/600, descrição 13–14/400, preço 15–16/700. Foto 92–108px quadrada, raio 8–10, object-fit cover, dimensão reservada, fallback neutro. Linha de produto 112–132px, divisória 1px, descrição resumida em 2–3 linhas, completa no detalhe. Mínimo 44px para área de toque; nenhum scroll horizontal da página, somente na faixa/carrossel. Desktop max 1120px com duas colunas a partir de largura suficiente; tablet uma ou duas conforme espaço real. Rodapé/sacola sticky apenas quando permitido; safe-area-inset-bottom, sem cobrir conteúdo. Modo claro/escuro: superfícies neutras e texto contrastante; primary/accent por restaurante, sem bordô obrigatório. Contraste alvo WCAG AA 4,5:1 texto normal e 3:1 elementos essenciais/large text. Sem animações excessivas, respeitar reduced-motion. Logo ausente: iniciais/placeholder. Nome longo quebra de linha. Não indicar aberto se horário desconhecido.

## 6. Jornadas e estados
A. NFC/QR → página existente → Cardápio → lista/âncoras/busca → detalhe → voltar para posição anterior → fechar e voltar à página NFC. Sem login obrigatório. Em consulta, ações de interesse apenas se recurso já disponibilizado; manter botão chamar garçom na jornada; nada de carrinho ou confirmação monetária.
B. Módulo de pedidos e contexto autorizados → detalhe → quantidade/nota/cadeira conforme política → adicionar ao rascunho → sacola fixa → revisar, remover/editar com preço estimado → confirmar → resposta real do servidor → recibo; nunca afirmar sucesso antes da resposta. Se contexto muda, não transferir sacola; se resultado incerto, repetir mesmo comando/chave, bloquear fechamento, não criar outro.
C. Admin/restaurante configura AUTO/EXTERNAL/NATIVE/BOTH/OFF e entitlements já existentes → edita produtos → cliente consulta atualizações. Falha no carregamento: retry; sem produtos: texto claro; sem resultado: limpar busca; imagem falha: placeholder; offline: não enviar interesse/pedido; preço mudou: atualizar e reconfirmar; esgotado: não adicionar; tag bloqueada: erro sem dados. Busca não pode consultar outro tenant.
D. Se a funcionalidade estiver desativada, não apresentar CTA nem fazer fallback para outra modalidade ocultada. Se módulo de pedidos ligado mas contexto indisponível, lista continua consultiva. Não mostrar “Adicionar” antes da confirmação do contexto.

## 7. Plano por entregas e pontos de decisão
**P0 — evidência direta (bloqueio de paridade exata):** registrar capturas do Tom's Chef em 390x844 e 1440x900, claro/escuro quando existir, início, scroll, categoria, busca vazia/preenchida, detalhe, sem foto/esgotado se encontrados, modal de informações e retorno. Não submeter pedido. Registrar data, viewport, URL, ações, screenshots e comportamento; medir tokens via inspeção manual. Substituir hipóteses deste relatório por evidência. Se cliente enviar prints ou gravação, rotular origem e dimensão.
**P1 — redesign consultivo sem migration:** reutilizar GET catálogo e dados de branding; fullscreen responsivo, topo, lista compacta, categoria ativa, busca local, navegação, detalhe e estados; preservar interesse, links, foco e bloqueios. Novos componentes sugeridos MenuHeader, MenuCategoryNav, MenuProductRow, MenuProductDetail, MenuSearch; nomes são propostas. Manter modo legado disponível via rollout por estabelecimento se houver mecanismo existente; se novo flag, aprovar antes.
**P2 — experiência de pedidos:** integrar seleção visual ao controlador existente, não criar segunda sacola ou endpoint concorrente. Regressão de staffView, revisão, assentos, contexto, idempotência, pending, CSRF, retries e offline. Separar visual do motor em pequenas alterações testáveis.
**P3 — merchandising opt-in:** destacar produtos selecionados, ordenar, título e limite sugerido 5. Extensão D1 aditiva e tenant-scoped apenas se aprovada; não inferir novo preço. Promoções e variações são propostas posteriores; validar preço, vigência, timezone, regras de sobreposição e snapshot de cobrança. Complementos exigem validação servidor de grupo/min/max/quantidade, preço adicional, auditoria, snapshots em pedido/cozinha/conta e testes. Sem duplicar catálogo.
**P4 — imagem, operação e métricas:** avaliar upload próprio R2 se URL externa se mostrar gargalo; validar MIME/tamanho, chave segregada por tenant, autorização, CSP e política de cache, não usar proxy arbitrário que permita SSRF. Métricas minimizadas sem dados pessoais: visualização de menu, busca, detalhe, interesse, conversão de pedido confirmado e erros; reutilizar eventos existentes quando possível. Nenhuma integração externa implicitamente habilitada.
**Decisões pendentes:** confirmar P0; escolher abertura fullscreen dentro do modal vs rota interna sem alterar URL da placa; foto esquerda/direita; destaque e promoções como opcionais; política de carrinho e vínculo de cadeira; mecanismo de rollout. Não decidir nova cobrança/PDV/delivery nesta tarefa.

## 8. Critérios de aceitação e regressão
| ID | Critério verificável |
|---|---|
| AC01 | 320/360/390/430/768/1440: sem overflow horizontal de página; imagem e texto sem sobreposição; safe area |
| AC02 | Logo real ou fallback, cores por estabelecimento, modo claro/escuro com contraste AA, texto longo |
| AC03 | Clique em categoria rola para título visível abaixo de sticky; scroll manual atualiza ativa; lista de categorias acessível |
| AC04 | Busca sem acento por nome/descrição/categoria, estado zero e limpar, sem inventar produtos |
| AC05 | Detalhe abre/volta sem perder busca, scroll ou sacola; teclado/foco/ESC/back do navegador sem loop |
| AC06 | Modo NATIVE/EXTERNAL/BOTH/AUTO/OFF em todas combinações de entitlement; garçom e conta preservados |
| AC07 | Consulta sem pedidos: interesse somente se permitido, sem valor ou carrinho; pendente e offline desabilitados |
| AC08 | Pedidos autorizados: quantidade/nota/cadeira, total em centavos, revisão e recibo real |
| AC09 | Dois toques, retry de rede e timeout não duplicam pedido; conflito de ocupação limpa rascunho corretamente; fechamento bloqueado quando envio incerto |
| AC10 | Categoria invisível e arquivado ausentes; sold out visível e não adicionável; tag inativa, tenant cruzado e CSRF rejeitados |
| AC11 | Zero/1/150 categorias, até limite 750 produtos; busca e scroll responsivos; política explícita se catálogo exceder limites |
| AC12 | Simular conexão lenta, foto 404, API 403/404/500, offline/reconexão; sem falsos sucessos |
| AC13 | Alvos iniciais de medição em homologação: LCP ≤2,5s, INP ≤200ms, CLS ≤0,1 em perfil mobile definido; orçamento de imagem thumbnail otimizada, lazy abaixo da dobra, sem download em massa. Não alegar desempenho medido antes de executar |
| AC14 | Testar Chromium e Safari/iOS real, Android, teclado e leitor de tela, reduced-motion; capturas comparativas de homologação |
| AC15 | CI verde no SHA exato, backup/restore se migration, smoke de NFC/chamados/conta/clube/pedido/KDS antes de produção; aprovação explícita e rollback documentado |

## 9. Referências
- [Galeria de referências e origem](REFERENCIAS.md) — screenshots externos e diagramas próprios, rotulados.
- [S1] https://ajuda.programaconsumer.com.br/cardapio-qr-code-menudino-para-mesas/
- [S2] https://ajuda.programaconsumer.com.br/como-receber-pedidos-do-menudino-no-consumer-desktop/
- [S3] https://ajuda.programaconsumer.com.br/produtos-em-destaque-no-menudino/
- [S4] https://loja.consumer.com.br/home/comparemenudino
- [S5] https://atualizacoes.consumer.com.br/menudino/nova-funcionalidade-de-promocoes-no-menudino
- [S6] https://atualizacoes.consumer.com.br/ — novo layout anunciado 29/05/2025, dark 22/10/2025, destaques e fidelidade 01/12/2025.
- [S7] https://ajuda.programaconsumer.com.br/como-publicar-seu-cardapio-online-e-receber-pedidos-pela-internet/
Consultas de referência em 08/12/2026. Nenhuma imagem, foto ou logomarca do Tom's Chef foi copiada. Nenhuma implantação, migration ou alteração de aplicativo nesta entrega.
