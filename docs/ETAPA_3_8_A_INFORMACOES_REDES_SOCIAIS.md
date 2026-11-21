# ORQUESTRA — Etapa 3.8-A: informações úteis e redes sociais

**Ambiente:** homologação `chore/homolog-cloudflare`.  
**Estado:** implementação em PR, sujeita ao CI, migração 0008 e aceite visual autenticado.

## Objetivo e UX
Preservar a tela NFC premium e as três ações originais (Ver Cardápio, Chamar Garçom e Pedir Conta). Somente restaurantes com conteúdo público habilitado exibem um botão discreto **Informações e redes sociais** abaixo das ações principais. Esse botão abre um bottom sheet glass no mobile e diálogo central no desktop. Nada é gravado quando o cliente abre o conteúdo; links sociais abrem no navegador externo com `noopener noreferrer` e `referrerPolicy=no-referrer`.

## O que o restaurante pode gerenciar
No menu lateral retrátil de `/restaurante`, item **Informações aos clientes**:

- Wi-Fi de **visitantes**: nome da rede e/ou instruções, campo ativável individualmente.
- Horário de funcionamento: texto, campo ativável individualmente.
- Acessibilidade: recursos do estabelecimento, campo ativável individualmente.
- Outras informações: orientações complementares, campo ativável individualmente.
- Redes sociais e site: Instagram, Facebook, TikTok, WhatsApp e site oficial com URL HTTPS validada e ativação por canal.

Campos desativados permanecem editáveis no painel, mas **não são enviados à NFC pública**. Se tudo estiver desativado ou vazio, a tela NFC continua como antes, sem botão extra. Nenhuma alteração de identidade visual ou cardápio pode ser feita por esta área, pois permanece sob controle TOORU.

As orientações alertam explicitamente que a URL pública de uma tag é copiável e dados ativados podem ser vistos por qualquer visitante. Não publicar senhas de Wi-Fi interno ou dados confidenciais.

## Infraestrutura / modelo de dados
Migração **`0008_restaurant_guest_content.sql`**: tabela nova `restaurant_guest_content` com `restaurant_id` como chave primária/FK, `content_json` limitado e exigindo JSON válido, `version` e `updated_at`. Nenhuma modificação em tabelas/URLs de tag, ocupações, sessões, pedidos, funcionários ou clientes. Restaurante sem linha tem conteúdo vazio (nenhum campo público habilitado).

A validação de entrada é restrita (`services/api/src/guestContent.ts`): tipos/booleanos, tamanhos de texto, caracteres de controle, HTTPS sem credenciais/fragments, domínios oficiais das plataformas conhecidas. Campos desativados não entram na projeção pública. JSON inválido no armazenamento apresenta conteúdo vazio, não detalhes administrativos.

### Endpoints novos (prefixo /api/v1)
- `GET /restaurant/guest-content`: exige sessão operacional ativa; lê só `restaurant_id` da sessão; retorna `{content,version}`, em que versão inicial é 0.
- `PUT /restaurant/guest-content`: exige sessão operacional ativa, Origin aprovado e `{version,content}`; valida e salva a preferência com controle otimista de versão para impedir overwrite silencioso entre dispositivos. Respostas 422 (inválido) ou 409 (alteração concorrente). Auditoria com ação `GUEST_CONTENT_UPDATED` e **apenas nomes de campos habilitados**, nunca o conteúdo confidencial ou links completos.
- `GET /public/tags/{publicTagId}` existente: adiciona `guestInfo` com **somente** dados públicos habilitados daquele restaurante. O JOIN usa o `restaurant_id` da própria tag e não aceita outro tenant do cliente. Não exige login do visitante e não modifica ocupação.

## Segurança e limitações
- A projeção pública contém SSID e orientações da rede de **convidados**, nunca dados desativados; habilitar uma instrução é decisão explícita do restaurante.
- URLs de redes sociais com domínios oficiais, e site somente HTTPS; sem esquemas como `javascript:`, HTTP, credenciais ou fragmentos.
- Ausência de conteúdo mantém o design anterior sem nova ação.
- Sem novas permissões, cookies, chamadas de serviço ou eventos WebSocket. Notificações da equipe e contagem das solicitações não foram modificadas.
- Edição concorrente protegida por `version`; as configurações de som, densidade de mesas e marca permanecem independentes.
- O painel público é acessível por NFC, portanto **não se deve considerar a tag como prova de presença física**.
- Esta etapa não inclui solicitações rápidas, avaliação no Google, Wi-Fi automático ou conexão do aparelho à rede.

## Testes obrigatórios e roteiro de aceite
1. Verificar `npm run typecheck`, `npm test`, migrações SQL em banco descartável, build frontend e CI.
2. Alterar conteúdo em **um restaurante de homologação**; conferir que o acesso **Informações e redes sociais** aparece em uma tag do mesmo restaurante, com logo/capa/cores já existentes e links HTTPS corretos.
3. Desligar uma informação ou rede e confirmar que desaparece da projeção pública após atualizar. Desligar tudo e conferir ausência total do acesso secundário.
4. Em um segundo restaurante, comprovar ausência de vazamento cruzado. Testar duas sessões operacionais editando versões simultâneas: a antiga deve receber conflito.
5. Testar mobile/desktop: fechamento por botão/Escape/fundo, foco, rolagem do bottom sheet, contraste e responsividade.
6. Testar as três ações originais NFC; pedidos de conta seguem prioritários e encerram ocupação normalmente.
7. Confirmar `0008` aplicada **somente ao D1 da homologação**, Worker atualizado, CI pós-merge verde, `main`/produção/TOORU_LP inalterados.

## Próximos pacotes
- **3.8-B:** solicitações rápidas (catálogo, domínio de chamados, D1, fila e WebSocket).
- **3.8-C:** convite opcional de avaliação no Google após fechamento da conta.
- **3.8-D:** jornadas E2E e aceites integrados.
- **4.1–4.4:** segurança, backups/restore, LGPD, NFC físico, carga, observabilidade e gate do piloto.

Roadmap amplo: `docs/ROADMAP_CONSOLIDADO_POS_DESIGN_2026-11-20.md`. Não publicar em `main` nem liberar piloto somente por este pacote.
