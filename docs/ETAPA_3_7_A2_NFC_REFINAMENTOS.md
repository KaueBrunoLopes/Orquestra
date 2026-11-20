# ORQUESTRA — Etapa 3.7-A2: refinamentos da interface NFC

**Solicitação:** manter a experiência 3.7-A1 com botões glassmorphism, skeleton durante a abertura real da tag, retirar o bloco “Suas solicitações”, substituir o rodapé pelo símbolo TOORU à esquerda + texto “Uma experiência, criada pela TOORU” e permitir alterar o texto de apoio independente da mensagem principal na aba Marca.

## Contrato visual e operacional
- Botões com superfícies translúcidas e desfoque `backdrop-filter`, acabamento responsivo, mantendo cor principal do estabelecimento no botão de garçom e contraste legível.
- O skeleton só aparece durante a primeira consulta da tag e abertura/carregamento de solicitações. Não mostra identidade genérica antes dos metadados, não dispara ações extras, não exibe falsos sucessos. Um erro de inicialização mostra opção de tentar novamente e o bloqueio é identificado.
- Não existe mais quadro “Suas solicitações” com histórico. Os avisos específicos de chamadas pendentes, bloqueios por tipo e mensagens de atendimento continuam reais, baseados na resposta da API/D1. A deduplicação, polling, status da ocupação e regras de chamadas permanecem.
- Rodapé em tamanho discreto, alinhado à esquerda, com `/tooru-mark.svg` e texto solicitado.
- Em Marca, novo campo “Texto de apoio abaixo da mensagem” (até 180 caracteres; pode ficar vazio). A prévia atualiza instantaneamente antes de salvar. Título e texto são independentes.

## Migração aditiva D1 — exclusivamente homologação
`database/migrations/0006_nfc_welcome_subtitle.sql`: adiciona `restaurants.welcome_subtitle`, com o texto atual como `DEFAULT`. Os restaurantes existentes conservam a frase atual até serem editados. Sem alterações de IDs, tags NFC, URL pública, contas, sessões, chamadas ou histórico.

`GET /api/v1/public/tags/{publicTagId}` passa a enviar `welcomeSubtitle`. `PATCH /api/v1/admin/restaurants/{id}` valida e salva o campo no bloco MFA existente. Listas administrativas passam a selecionar também `welcome_subtitle`, inclusive na paginação.

O workflow de **homologação apenas**, após os testes, verifica o nome e UUID do D1 permitido e executa `wrangler d1 migrations apply ... --remote` **antes** do deploy Worker. A Cloudflare documenta o backup automático de migrações remotas, mas é necessário confirmar no log do GitHub que a migração foi aplicada corretamente; falhas bloqueiam o deploy. Não usar D1 de produção nem `main`.

## Validação objetiva (somente quatro verificações)
1. Abrir uma tag de homologação no celular com conexão lenta: ver skeleton e, ao concluir, a mesma tela final sem piscar com uma marca genérica.
2. Conferir o vidro nos cartões, rodapé à esquerda, sem “Suas solicitações”; quando chamar garçom ou pedir conta em mesa descartável, verificar aviso específico e bloqueio de duplicação.
3. No Admin → restaurante → Marca, alterar somente o texto de apoio, conferir a prévia, salvar, atualizar a página NFC e verificar persistência. Testar também o campo vazio.
4. Verificar no GitHub CI, migração remota, Worker de homologação e que `main`/produção não mudaram. Não testar tags físicas de clientes reais.

**Gate:** PR único 3.7-A2, testes Node, SQLite, TypeScript, build, migration remota e deploy. Próximo pacote 3.7-B1 (painel do restaurante) somente após aceite visual.
