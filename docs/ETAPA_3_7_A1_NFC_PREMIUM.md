# ORQUESTRA — Etapa 3.7-A1: experiência NFC premium

**Origem visual:** referência enviada pelo proprietário: tela imersiva de restaurante com fotografia de fundo, logotipo central, saudação e três cartões verticais (Cardápio, Garçom, Conta). A referência é a direção visual, não uma imagem incorporada ao produto.

## Entrega
- Novo layout **somente em `/t/{publicTagId}`**, com fotografia `coverUrl` em toda a tela, degradê legível e fundo alternativo em CSS quando a foto não estiver configurada/indisponível.
- Marca `logoUrl` central sem nome duplicado; fallback por nome do restaurante quando não existe imagem ou esta falha.
- Chip de identificação da mesa, mensagem `welcomeMessage` personalizada e três cartões premium em **coluna** na ordem: Cardápio (somente quando há `menuUrl`), Chamar Garçom, Pedir Conta. Garçom recebe `primaryColor`; demais cartões são claros, com ênfase nas duas ações.
- Blocos de erro, offline, chamado pendente, confirmação e encerramento mantidos com mensagens reais, sem botões falsos.
- A imagem, o logo e a cor vêm apenas de dados da API pública da tag; sem imagens fictícias ou dependências externas.
- A pré-visualização da aba Marca, no Admin TOORU, passou a demonstrar o novo layout usando os valores ainda não salvos, com botões **desativados e ilustrativos**.

## Comportamento preservado
A UI não modifica: sessão da tag (abertura e recuperação), chamadas `WAITER`/`BILL`, chave de idempotência, bloqueio de duplicação, priorização da conta na operação, consulta do cliente, atualização de metadados, erros, notificações WebSocket do restaurante, histórico, autenticação, D1, identificador NFC ou URL permanente.

O link do cardápio abre em nova aba e continua registrando visualização quando a sessão estiver conectada, mas não impede a visita ao cardápio caso o registro falhe. Não existe menu hamburguer sem ação real.

## Acessibilidade e dispositivos
- Layout mobile-first para telas de 320px e maiores; scroll natural se o dispositivo for baixo, fontes fluídas, alvo de toque >=44px, foco visível.
- Respeitar `prefers-reduced-motion` e `safe-area-inset`; evitar vídeo ou animações pesadas.
- Degradê sobre a foto e superfícies claras para texto/controles.
- CSS exclusivo `.client-experience` e preview `.client-experience.brand-preview`; o painel `/restaurante` não muda.

## Validação mínima da homologação (aceite visual manual)
1. Abrir tag de restaurante com logo, capa e cardápio: conferir identidade, três cartões, mesa correta e enquadramento no mobile. Conferir no Admin que a prévia acompanha o visual.
2. Conferir restaurante sem capa/logo/cardápio: fundo elegante, nome no lugar do logo, dois cartões sem espaços vazios. Não alterar tags físicas.
3. Em mesa descartável de homologação, testar uma solicitação WAITER e BILL, confirmar proteção contra clique duplo e mensagens reais; conferir no painel da operação sem modificar regras.
4. Validar estados de offline, bloqueio, atendimento encerrado e histórico de solicitações com o mínimo de cenários, sem repetir todos os 70 testes.

## Publicação
Um único PR de `design/etapa-3-7-a1-nfc-premium` para `chore/homolog-cloudflare`, CI + pré-deploy e Wrangler homologação. O aceite visual é obrigatório **antes de iniciar A2**. Sem alterações em `main`, produção, site TOORU, backend, D1 ou URLs NFC.
