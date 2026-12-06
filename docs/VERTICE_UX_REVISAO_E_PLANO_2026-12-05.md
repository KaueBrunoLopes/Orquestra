# Vértice — revisão de experiência do usuário e plano de simplificação (05/12/2026)

Pedido do proprietário (05/12/2026): o sistema não está intuitivo, principalmente a gestão. Avaliar o projeto
inteiro do ponto de vista de quem usa, simplificar jornadas e a lógica das funções, reescrever o planejamento e
levar o tema Blue Gray (o mesmo do `/restaurante` e do `/equipe`) para **todos** os painéis e sites. A mensagem
vale como autorização para redesenhar o Admin, o login do `/restaurante` e o NFC.

Método: todas as telas foram percorridas num Worker local com D1 local e dados fictícios (restaurante
"Cantina Fictícia", 3 mesas, 3 tags, admin com TOTP), em computador e celular, claro e escuro. Nenhuma regra de
negócio, permissão, MFA ou isolamento foi alterada por esta revisão.

## 1. Diagnóstico por jornada

### J1 — TOORU cadastra e ativa um restaurante (`/admin`)
| Atrito observado | Efeito | Correção planejada |
|---|---|---|
| O que falta para ativar só aparece no fim da aba **Configurações** ("Pronto para ativar?") | O botão **Ativar restaurante** fica cinza sem explicação visível | Cartão **Configuração do restaurante** no topo, com os passos, o estado de cada um e um botão que leva à aba certa (UX2) |
| Cinco abas sem ordem sugerida (Marca, Mesas, Acessos, Configurações, Auditoria) | Não se sabe por onde começar | O cartão acima define a ordem; as abas continuam para edição livre (UX2) |
| Criar uma mesa com nome repetido devolvia **503 genérico** | Parece pane do sistema | Erro `TABLE_LABEL_TAKEN` com mensagem clara (UX2) |
| Módulos Vértice: caixas de seleção desalinhadas, estado em texto corrido ("Chaves de equipe: configuradas · Gerente MFA e aparelho: pendentes · Ocupações abertas: sim") e dependências explicadas só depois do erro | O usuário não entende o que pode ligar agora nem o que falta | Cartões por módulo com descrição, dependências marcadas automaticamente e motivo do bloqueio ao lado de cada um (UX2) |
| Tema creme/bordô diferente dos painéis já aprovados | Parece outro produto | Blue Gray (UX1) |

### J2 — Ligar os módulos novos (Admin → `/restaurante` → `/equipe` → Admin)
A ordem real no código é linear, não um ciclo:
1. Admin liga **Cardápio interno** e **Equipe individual** (exige só as chaves do Worker).
2. No `/restaurante` → **Equipe e aparelhos**, o restaurante cadastra o **gerente** com PIN (enquanto não existe
   gerente com MFA, a conta do restaurante pode cadastrar) e gera um **código de pareamento** para o aparelho.
3. No `/equipe` desse aparelho: identificador + código, depois PIN, depois **MFA** do gerente.
4. A partir daí, cadastros protegidos (cardápio, equipe) exigem o gerente com MFA **no mesmo navegador**.
5. Admin liga **Pedidos e comandas + KDS** (exige gerente com MFA e aparelho, e nenhuma mesa ocupada).

Atritos: nenhuma tela diz qual é o próximo passo; o Cardápio aparece "somente para consulta" sem explicar que
falta entrar como gerente no `/equipe`; o link "Abrir acesso da equipe neste aparelho" é um texto solto;
formulários com borda crua. Correção: **guia da equipe** no `/restaurante` com os passos 2–4 e o estado de cada um,
e aviso do Cardápio que leva direto ao passo pendente (UX3). O PR #132 (só texto no Admin) é absorvido pelo UX2.

### J3 — Restaurante no dia a dia (`/restaurante`)
Mesas e chamados estão bons (Blue Gray aprovado em 03/12). Atritos menores: **Configurações** quebra cada assunto
em três cartões (título, conteúdo, salvar) com botões "Recarregar" repetidos; rodapé ainda diz "ORQUESTRA por TOORU".

### J4 — Funcionário (`/equipe`)
Corrigido no PR #131 (mesas e chamados, aviso de módulos desligados, Blue Gray). Faltava um caminho a partir do
login do restaurante: o login agora tem "Sou funcionário: entrar com meu PIN" (UX1).

### J5 — Cliente na mesa (NFC `/t/...`)
Fluxo simples e correto. Visual escuro com degradê, diferente dos painéis. Passa a Blue Gray claro/escuro conforme
o tema do celular, com a **cor principal do restaurante** como cor dos botões de ação (UX1).

### Coerência visual e de nome
Antes: três estéticas (creme/bordô no Admin, logins, NFC e página inicial; Blue Gray no `/restaurante` e `/equipe`).
Depois do UX1: uma só. Nome exibido decidido pelo proprietário em 05/12/2026: **Orquestra Restaurante**, com a TOORU
como marca da empresa (seção 4).

## 2. Princípios aplicados
1. Uma tela sempre diz **o próximo passo** e por que algo está bloqueado.
2. Cada regra continua no servidor; a interface só explica e encaminha (sem atalhos de permissão).
3. Mesmo design em todos os pontos: tokens Blue Gray, bordô TOORU como ação, cor do restaurante no NFC.
4. Mensagens de erro em português claro, nunca códigos genéricos.
5. Nada novo é gravado no navegador do cliente ou em aparelhos compartilhados.

## 3. Planejamento reescrito
| PR | Escopo | Estado |
|---|---|---|
| UX1 | Blue Gray em Admin (claro/escuro), login do Admin, login do `/restaurante`, NFC (claro/escuro pelo aparelho), página inicial com as três entradas (restaurante, equipe, TOORU) e política de privacidade. Tokens compartilhados em `apps/web/src/shared/blueGray.css` | PR #133, publicado na homolog em 05/12/2026 (FF `597b9b7→946a53e`, deploy 47542147156) |
| UX2 | Admin: cartão **Configuração do restaurante** (marca → mesas → tags → senha → ativar → módulos → gerente → Pedidos/KDS → caixa → impressão), módulos em cartões com dependências automáticas e motivos, erro claro de mesa repetida. Substitui o PR #132 | PR UX2+UX3 (mesmo PR) |
| UX3 | `/restaurante`: guia da equipe (gerente, pareamento, `/equipe`, MFA) com estado, Cardápio somente consulta explicando o passo pendente, formulários de equipe em Blue Gray | PR UX2+UX3 (mesmo PR) |
| UX4 | Ajustes finos: Configurações do restaurante em cartões únicos, ações por mesa agrupadas no Admin | Se couber antes do lançamento |
| Lançamento | Publicar cada PR na homologação (etiqueta + backup), validação visual do proprietário, FF da `main` para produção | Depois do aceite |

Continua igual: piloto dos módulos em restaurante fictício (etapas do CONTEXTO, seção 11), Impressão manual desligada
até o teste físico, Access/WAF, WebSocket autenticado, carga e restauração remota ainda sem comprovação.

## 4. Decisões que dependem do proprietário
1. **Nome exibido do produto**: decidido em 05/12/2026, **Orquestra Restaurante**. Aplicado em títulos das abas, página
   inicial, rodapés do Admin, do `/restaurante` e do NFC ("Orquestra Restaurante, uma experiência criada pela TOORU"),
   política de privacidade ("Privacidade no Orquestra Restaurante"), cabeçalhos do `/equipe` e notificações do Admin.
   "Vértice" continua só como nome interno (código, documentos, Workers). A TOORU segue como marca da empresa.
2. Aceite visual do novo Blue Gray no Admin, logins, NFC e página inicial antes da produção.

## 5. O que mudou em UX2 e UX3 (para conferência)
- **Admin → restaurante**: cartão "Configuração do restaurante" logo abaixo do cabeçalho, com barra de progresso,
  "Próximo: …" e um botão por etapa (abre a aba certa ou ativa o restaurante, com a confirmação de sempre). Fecha
  sozinho quando as etapas obrigatórias terminam. Os módulos Vértice entram na lista só depois da ativação.
  O antigo "Pronto para ativar?" no fim da aba Configurações saiu (estava duplicado e escondido).
- **Recursos contratados**: cartões por módulo com descrição, "Precisa de", motivo do bloqueio e etiqueta "Ligado";
  marcar Pedidos marca Cardápio, Equipe e KDS juntos; desmarcar Cardápio ou Equipe desliga o que depende deles;
  resumo "Vai ligar / Vai desligar" antes de salvar. As mesmas regras continuam no servidor
  (`validDependencies`), e um teste confere as 64 combinações contra a expressão do servidor.
- **Mesa repetida**: `POST /admin/restaurants/{id}/tables` responde 409 `TABLE_LABEL_EXISTS` (mensagem já existente),
  não mais 503. Mesa sem tag mostra "Nova tag NFC" como botão principal.
- **/restaurante → Equipe e aparelhos**: "Configure a gerência em 4 passos" (cadastrar gerente → autorizar este aparelho
  → /equipe com PIN e MFA → voltar e atualizar), com o estado real de cada passo e o botão do próximo.
- **/restaurante → Cardápio** somente consulta: explica que falta a gerência conectada neste aparelho e leva ao /equipe
  ou ao guia da equipe.


## 6. Ajuste após o teste do proprietário (05/12/2026, tarde)

O proprietário testou o fluxo da gerência e o achou confuso: o `/equipe` mandava ir ao `/restaurante`, e lá a tela
de equipe ficava vazia sem o gerente conectado no mesmo navegador. Decisões dele, aplicadas no PR seguinte ao #134:

1. **Gerente sem autenticador.** A TOORU cria o login do gerente no Admin (aba Acessos), com nome e PIN, e gera o código
   do aparelho dele.
2. **O gerente cadastra a equipe no próprio `/equipe`**, como primeiro bloco da tela (novo funcionário, lista, PIN,
   desativar, autorizar e revogar aparelhos).
3. **O `/equipe` não mostra ferramentas indisponíveis**: só o que está ligado e permitido ao perfil.
4. O cardápio volta a ser editável pelo login do restaurante sem depender da gerência no mesmo navegador (consequência
   direta de 1: a dependência entre painéis era a causa da confusão).

O guia de 4 passos da gerência no `/restaurante` e o aviso de cardápio travado (UX3) foram removidos por perderem o
sentido. Detalhes técnicos e garantias mantidas: `CONTEXTO_ATUAL_VERTICE.md`, seção 2.2.

## 7. Capa inteira no NFC (06/12/2026)
O proprietário perguntou por que a capa não aparecia inteira e tinha um degradê em cima. Causa: no UX1 a capa virou uma
faixa de 150–220 px no topo que se dissolvia no fundo da página. Correção: com capa cadastrada, a foto volta a ocupar a
tela toda (fixa ao rolar, recorte `cover`), com um véu leve e uniforme para leitura, sem degradê; boas-vindas, legenda e
rodapé ganham fundo próprio. Sem capa, continua a faixa suave da cor principal. A prévia do Admin segue o mesmo visual.

## 8. Página do cliente nas cores do restaurante (06/12/2026)
Pedido do proprietário: a página do cliente (NFC) não acompanha mais o modo claro/escuro do celular e segue sempre as
cores do restaurante (fundo na cor principal quando não há capa). Sem caixas atrás do logo e das boas-vindas: textos em
branco com sombra suave. A capa fica parada: ocupa a tela toda com altura fixa (`100lvh`), sem mover, aumentar ou
diminuir ao rolar ou quando a barra do navegador aparece/some, com véu escuro uniforme, sem degradê. Botões continuam em
cartões claros (cardápio, conta) e na cor principal (chamar garçom). O Clube de Benefícios é tratado no PR próprio.

## 9. Cores livres (06/12/2026)
Pedido do proprietário: o servidor deixa de recusar cores por contraste (antes exigia 4,5:1 da cor principal com branco
e da cor de apoio com texto escuro). Só o formato `#RRGGBB` continua obrigatório. No Admin, se a cor principal deixar o
texto branco difícil de ler (contraste abaixo de 3:1), aparece um aviso que não impede salvar.

## 10. Logo acompanha a rolagem (06/12/2026)
Pedido do proprietário: ao rolar a página do cliente, o logo do cabeçalho some suavemente e uma versão menor aparece fixa
no canto superior direito, "viajando" do centro (transição de 0,42 s). Tocar nele volta ao início. Implementado em React
(`FloatingBrand.tsx`, IntersectionObserver, sem ouvir cada rolagem), sem caixa atrás do logo, abaixo das janelas
sobrepostas. Com "reduzir movimento" no aparelho, aparece sem animação. A capa continua parada.
