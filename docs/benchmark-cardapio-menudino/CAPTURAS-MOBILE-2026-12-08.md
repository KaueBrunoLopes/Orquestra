# Capturas mobile do Tom's Chef — 08/12/2026

Origem: nove screenshots enviados pelo proprietário nesta conversa. Todos JPEG 600×1536, Android/Chrome, hora exibida 20:57–20:58, tema escuro. Resolução do arquivo, não viewport CSS medido. Imagens originais permanecem nos anexos; este manifesto e a análise registram a evidência no GitHub sem republicar fotografias/logos de terceiros. Nenhum JPEG foi gravado neste commit; não alegar anexação binária. Evidência externa automatizada HTTP 403 em todos viewports (run 48185280329).

| Arquivo | Conteúdo observado | SHA256 |
|---|---|---|
| 1000296751.jpg | Início, marca, botões busca/compartilhar, categorias e lista | 5c3be5d490248d65b2b4d46a2f7063e616cd054edaecbcedac938b8aad4f9f50 |
| 1000296753.jpg | Rolagem Entradas, barra fixa, linhas compactas | c8a4ee90938d02a738732b93a0452b0b00502d0cb7e0b7b7be65a28bbf7d48a5 |
| 1000296755.jpg | Lançamentos, sublinhado ativo, foto fallback | f960a60f896e14fa9c53d58bad1530848dafc00ce0415aa81f5ff8c46b718361 |
| 1000296757.jpg | Detalhe, hero foto, retorno, grupos | 8228d6d321f098363a53531a49f46b93d03a65414207c24e1fde2c489d4888de |
| 1000296759.jpg | Detalhe rolado, seleção opcional até 1 e adicionais pagos | d41b9c7d28722e8ba12183fe057e301db05ac40ac4fceae5b099734e97800bcc |
| 1000296761.jpg | Outro detalhe rolado, título fixo, grupos e valores extras | e8e79d5390a3475dbe871e688fa3f8e3af36c7882deee937de1670a8cf757aa4 |
| 1000296763.jpg | Informações, capa/logo, nome e blocos entrega | b5ddafa3a84f292d59f58beab15049e6f64ef1926488f710b19101ce9d21d542 |
| 1000296765.jpg | Informações roladas, horário e meios de pagamento | dba223418bec3190685296fce9c2005121ca8dcc320538240acd95dad63461cc |
| 1000296767.jpg | Menu expandido de categorias, lista centralizada | e1d7e825b0b53f6feed024d1470d650ab679c483be0832851d7bfb81c60999a2 |

## Observado
- Fundo escuro amostrado RGB 26,26,26. Acento vermelho da marca; títulos claros fortes, descrições cinza. Não identificar fonte exata a partir de screenshot. Fotos quadradas 192×192 px em captura 600px de largura (~32% largura), margem ~28px (4,7%), gap foto/texto ~14px. Linhas de produtos separadas por divisor fino, título e descrição até duas linhas no exemplo, preço na parte inferior. Sem cartão elevado em cada produto. Categorias com título forte em caixa alta e chevron; barra horizontal e sublinhado vermelho acompanham rolagem; botão de reticências abre lista de categorias em tela cheia.
- Cabeçalho de marca com logo circular, nome e seta para informações; busca circular no topo e compartilhar. Ao rolar, marca some e toolbar/categorias permanecem. Detalhe usa foto grande quase quadrada, descrição completa, retorno sobre foto (e cabeçalho fixo após rolagem), grupos opcionais com barra lateral vermelha, opções separadas por linhas, preços extras alinhados à direita. Informação de mínimo/máximo visível no exemplo de ponto da carne. Não observar seleção real ou compra: imagens localmode consultivo; ausência de CTA de compra nestas capturas não prova fluxo delivery.
- Informações usam capa, logo sobreposto, faixa de cor da marca, horários e meios de pagamento. Menu de categorias tem alvos amplos e lista vertical.
## Tradução para Orquestra
- Layout mobile tela cheia, fotos 32vw limitadas, margens 4,6vw, lista compacta e duas colunas propostas para desktop/tablet. Títulos/cores configurados, tema claro/escuro com contraste, preço legível, ícone neutro quando foto falta. Toolbar retorno/busca/tema; não oferecer compartilhamento de URL operacional, por risco de link salvo. Marca/mesa/horário/aviso e redes existentes; sem inventar frete, mínimo de delivery, prazo, endereço, meios de pagamento ou status aberto.
- P1B detalhe de leitura, foto ampliável, categoria ativa, recolher, navegação e retorno preservando compositor. P2 deverá oferecer seleção real, quantidade, sacola e confirmação explícita; P4 grupos e adicionais com validação servidor e snapshot. Não renderizar opções falsas. Usar cores/logos/fotos de cada restaurante, não copiar conteúdo do benchmark.
- Ainda faltam evidências de sacola e busca em uso, desktop/tablet/light e comportamento de seleção. Implementação dessas áreas seguirá requisitos próprios, não alegação de reprodução exata. Nenhum pedido efetuado.
