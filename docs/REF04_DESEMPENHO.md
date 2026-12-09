# REF-04 — Baseline de desempenho NFC e atendimento

08/12/2026. Baseline operacional publicada: REF-02 + SEC01 + UX21 no SHA 1d9333bdf61e42fd17bb80a8b7c1b14893b62e85. REF-03 (#183) incorporada por ancestralidade. Candidato exclusivamente documental e de medição/teste, nenhuma alteração no código distribuído, schema, credenciais, configuração Cloudflare ou dados. Não declarar ganho antes de comparar resultados.

## Evidência disponível (REF-02)

| Medida | Evidência | Valor |
|---|---|---:|
| JS inicial público gzip (build) | Gate de bundle REF-02, navegador 48079157791 | 109027 B |
| CSS inicial público gzip (build) | Mesmo gate | 36219 B |
| Orçamento máximo existente JS/CSS gzip | scripts/vertice_client_bundle_budget.mjs | <180000 / <65000 B |
| Referência histórica UX17 JS/CSS gzip | Mesmo script | 210400 / 59890 B |
| Redução vs UX17 (bytes, não tempo de carga) | Cálculo das medidas acima | JS 48,18%; CSS 39,52% |
| Workers / D1 leituras / D1 gravações | Auditoria R05 no deploy homolog REF-02, snapshot diário | 1,8% / 1,5% / 2,5% |

Nenhuma amostra física ou p50/p95 remoto confirmado. Não extrapolar snapshot de quota para capacidade comercial. Os números do bundle não incluem fonte/imagem de estabelecimento e não são transferência medida em dispositivo.

## Medidor novo

Script scripts/vertice_ref04_performance.e2e.mjs, executado após toda a bateria existente no workflow Vertice P2-P7 - navegador; artefato JSON ref04-performance-RUN-ATTEMPT com dados sintéticos, 30 dias de retenção. SHA exato via GITHUB_SHA (em pull_request pode ser merge ref do GitHub; vincular ao head_sha do run para gate). Não muda threshold de bundle, não ignora timeout/falha, não usa retry para esconder erro. Métricas informativas, sem threshold de latência arbitrário até baseline.

- Build real Vite preview em loopback fixo; toda requisição fora da origem abortada. API/cover fictícios, sem credencial ou URL de placa comercial. POST /open é fixture, não abre mesa real; navegação não pode enviar solicitação. Nenhum D1 ou Worker remoto.
- Chrome Android, Safari iPhone e Firefox estreito: 10 pares contexto novo/reutilizado com atraso artificial API 40ms e capa 120ms; Chrome também 10 pares com API 350ms/capa 700ms. 80 visitas no total, 10 amostras por grupo. Emulação, não hardware; context.route desabilita cache HTTP, logo reutilizado não equivale a cache quente. Fontes externas bloqueadas (fallback), não mede CDN.
- Startup: navigation start até conteúdo revelado, sem inert/splash, botão de atendimento habilitado, mais dois frames; capa deve estar decodificada e consultas iniciais presentes. Mede abertura inicial e registra quantidade de chamadas metadata/open/status/quick/cover. Tempos incluem espera do splash.
- Menus: captura de click no browser até DOM visível/ausente com título esperado e dois frames; rápidos abrir/fechar, bebidas abrir, subgrupo abrir/voltar/fechar. Valida quantidade sem POST. Não mede INP oficial, toque de hardware, renderização efetiva da tela ou demora de ação antes do click. 
- Reporta min, mediana nearest-rank p50, p95 nearest-rank e max; com n=10 p95=max, estimativa direcional. Guardar amostras cruas por cenário, não misturar navegadores. Para decisão de performance usar repetições >=30 por cenário em dispositivo e rede representativos, condições iguais e comparar distribuição. 
- Execução local (apenas ambiente fictício): npm ci; npm run build -w apps/web; instalar playwright@1.65.1 conforme workflow (sem alterar manifest/lock); instalar browsers; iniciar npm exec -w apps/web -- vite preview --host 127.0.0.1 --port 4173 --strictPort; executar node scripts/vertice_ref04_performance.e2e.mjs. Nunca apontar a URL para produção.

## Pontos de custo identificados (leitura de código, sem mudança)

| Área | Comportamento vigente | Ação segura |
|---|---|---|
| Splash UX20 | mínimo 450ms, inspeção a cada 60ms, 2 inspeções estáveis, teto mídia/fontes 5s; sessão não pode ser contornada | Medir tempo de metadata, sessão, mídia/fontes; só ajustar após evidência, preservar reveal completo |
| Rede | GET metadata iniciado junto ao chunk, sessão abre somente quando visível; metadata 20s, bloqueio 10s, status 10s em página visível/online | Não aumentar polling nem cachear dados privados; estimar requisições por sessão e medir carga D1/DO na REF-08 |
| Fontes | CSS Google opcional, aguarda fonts.load e fallback; pesos 400–800 conforme família | Comparar fontes reais/fallback no dispositivo; nenhuma remoção ou troca visual agora |
| Imagens | Decode das imagens reais, fallback com omissão durante visita | Testar capa/logo/campanha reais de tenant fictício com tamanhos representativos, não copiar mídia privada |
| Menus UX21 | animação/blur removidos, fechamento síncrono, rápidos/bebidas usam catálogo local | Medir click-to-DOM/frames e manter testes existentes; cardápio nativo/clube sob demanda precisam medir separadamente |
| WebSocket / D1 | REF-02 revalidação após revogação + antes do broadcast, sem polling extra | Medir fanout/consultas com fixture ou homolog isolada; nenhuma flexibilização de auth |

## Protocolo físico e remoto (pendente)

Usar mesa de teste autorizada em homolog e smartphone Android/iPhone reais. Não escanear ou abrir placa de restaurante ativo para benchmarking. Separar visita fria (nova sessão de navegador + cache limpo) e quente (mesmo browser/recurso, controlar sessão sem encerrar ocupação real), conexão Wi-Fi e móvel, tela ligada, versão/SHA, navegador, perfil de rede; >=30 amostras por grupo, excluir apenas ensaios invalidados por critério pré-declarado, registrar falhas separadamente. NFC físico: medir tap->navegação separadamente de navigationStart->atendimento; QR/link equivalentes como controle. Usar gravação local/DevTools/Performance API em dispositivo de teste, sem coletar IDs públicos, cookies ou dados de clientes. Medir capa/logo/fontes, latência de requests (TTFB/duração), splash e ações locais, cardápio/clube sob demanda. D1/DO: relatório agregado de quota/consultas e teste isolado de carga, sem restore ou escrita em produção. Registrar p50/p95 e cenário; não chamar emulação de prova física.

## Gate e próximos passos

REF-04A medidor + documentação implementados; execução CI e leitura do artefato pendentes. REF-04B baseline física/remota e otimizações comprovadas pendentes. Não publicar runtime apenas para coletar medição: candidato de scripts/docs pode seguir fluxo normal quando autorizado ou integrar próxima fatia. Se CI falhar, diagnosticar; não remover gates existentes. REF-05 só extrair fatias com contratos e baseline de não regressão; nenhuma limpeza efetiva nesta fase. Pendências REF-02 (WAF, Access, WS autenticado, DR independente) continuam abertas.


## Decisão posterior — 08/12/2026

REF-04A aprovada e publicada: browser 48089195953, 80 visitas; homolog 48092078486, prod 48092898705, CI main 48092899171 success. SHA ab7cd7381c9d3fc304bf15e990134e62fa0fb049. Proprietário adiou investigação específica Safari (REF-04B); não desabilitar testes WebKit nem alegar ganho físico. [Evidência](https://github.com/KaueBrunoLopes/Orquestra/pull/184#issuecomment-7521484973). REF-05 permanece pendente. UX22 é uma melhoria visual pontual independente.
