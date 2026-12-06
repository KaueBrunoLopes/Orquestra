# Clube de Benefícios (fidelidade) — versão simplificada

Decidido pelo proprietário em 06/12/2026 (entrevista encerrada a pedido dele: "o sistema mais simplificado e funcional").
Primeiro módulo da expansão modular (grupo Loyalty). Diagnóstico e plano E0–E9 no Claude Doc da expansão.

## Regras decididas

| Tema | Decisão |
|---|---|
| Identificação | Nome e WhatsApp. Sem SMS nem serviço pago |
| Consulta de saldo (NFC) | O cliente digita o WhatsApp e vê os pontos daquele número. A resposta mostra só pontos (sem nome, sem valores em reais); limite de 8 consultas por minuto por sessão e 40 a cada 10 min por rede |
| Ganho de pontos | O restaurante escolhe: valor gasto (padrão, 1 ponto por R$ 1,00, arredondado para baixo), visita (máx. 1 por dia) ou os dois. Comanda opcional; se informada, não pontua duas vezes |
| Quem lança | Só a equipe no `/equipe`, com PIN individual: garçom, caixa e gerência. Cozinha não opera o Clube. Desfazer: só gerência, com motivo |
| Validade | Definida pelo restaurante (padrão 12 meses). Vence antes, sai antes. Aviso 30 dias antes |
| Recompensas | Livres, escritas pelo restaurante: nome, descrição, pontos, disponível. Editar não muda resgates já feitos |
| Resgate | A equipe escolhe a recompensa e toca em "Gerar código para o WhatsApp": abre o WhatsApp do aparelho do restaurante (link wa.me, gratuito) com um código de 6 números para o número do cliente. O cliente informa o código e a equipe confirma. Código vale 10 minutos, 5 tentativas, uso único |
| Limite | Uma recompensa por cliente por dia (no fuso do restaurante) |
| Mudança de regra | Só vale para novos lançamentos (cada lançamento guarda a versão da regra) |
| Ligar | Ligar o módulo no Admin já liga o Clube com as regras padrão e o botão aparece no NFC (ajuste após o teste do proprietário, 06/12/2026: antes o programa nascia pausado e nada aparecia) |
| Pausar | Congela: saldos guardados, pontos continuam vencendo; ninguém ganha nem troca |
| Regulamento | Gerado automaticamente das regras + observação opcional do restaurante |
| LGPD | Nome e WhatsApp cifrados (AES-GCM, `CUSTOMER_DATA_KEY`); restaurante apaga o cadastro a pedido (anonimiza e encerra os pontos). Sem uso para propaganda |

**Risco aceito:** quem souber o número de alguém vê o saldo de pontos dessa pessoa (só os pontos). Alternativa mais
segura, se o proprietário quiser depois: pedir o código do WhatsApp também para ver o saldo.

## Onde fica

| Peça | Arquivo |
|---|---|
| Banco | `database/migrations/0031_vertice_club.sql` (aditiva: coluna `loyalty_enabled` e 4 tabelas) |
| Regras puras | `services/api/src/domain/verticeClub.ts` |
| Rotas | `services/api/src/routes/verticeClubRoutes.ts` (`/api/v1/public/tags/{tag}/club*`, `/api/v1/vertice/staff/club*`, `/api/v1/restaurant/club*`) |
| Telas | `apps/web/src/club/` (`RestaurantClub`, `StaffClub`, `ClubSheet`); módulo no Admin em `apps/web/src/admin/verticeModules.ts` |
| Testes | `services/api/test/vertice_club_http.test.ts`, `vertice_club_domain.test.ts`, `scripts/vertice_club_ui.e2e.mjs` |

## Busca, ficha do cliente e mensagens (06/12/2026, pedido do proprietário)

- **Busca** na aba Clube de Benefícios do `/restaurante` (lista de clientes agora fica no topo): nome (sem acento e sem
  maiúsculas, palavras em qualquer ordem) ou parte do WhatsApp (3+ números, por exemplo os 4 últimos). Como nome e
  telefone são cifrados, o servidor abre os 2.000 cadastros mais recentes e devolve os 50 primeiros que batem
  (`GET /api/v1/restaurant/club/members?q=`, limite de 30 buscas por minuto). O `/equipe` continua consultando só pelo
  número completo.
- **Ficha do cliente**: saldo para usar, pontos que vencem em 30 dias, data de entrada, último movimento, histórico e
  mensagens (`GET /api/v1/restaurant/club/members/{id}` devolve `summary` junto do histórico).
- **Mensagens pelo WhatsApp do restaurante**, no painel e no `/equipe`: Saldo, Pontos vencendo e Recompensas ao alcance.
  O servidor monta o texto e um link `wa.me` para o número do cliente; a equipe vê a prévia e abre o WhatsApp do próprio
  aparelho. Sem custo, sem envio automático e **sem mensagem livre** (finalidade do Clube, nada de propaganda). Quando
  não há o que avisar, recusa (`CLUB_NOTHING_EXPIRING`, `CLUB_NO_REWARD_READY`). Cada link gera um registro de auditoria
  sem dados pessoais (`VERTICE_CLUB_MESSAGE_LINK`). Rotas `POST .../members/{id}/message` com `{kind}` em
  `/api/v1/restaurant/club` e `/api/v1/vertice/staff/club`. Sem migração.

## Atender cliente no painel do restaurante (06/12/2026, cartão do proprietário)

- Na aba Clube de Benefícios do `/restaurante`, o botão **Atender cliente** abre o mesmo atendimento do `/equipe`:
  consultar pelo WhatsApp, cadastrar, lançar pontos (valor ou visita), trocar recompensa com o código do WhatsApp,
  mensagens e, para a gerência, desfazer com motivo.
- O painel do restaurante é um login compartilhado, então a regra D3 continua valendo: quem atende escolhe o próprio
  nome e digita o **PIN individual**. Cozinha não aparece. Errar o PIN conta no mesmo bloqueio do `/equipe`
  (5 erros, 15 minutos) e fica registrado em `vertice_staff_audit` (`CLUB_DESK_PIN_FAILED`, `CLUB_DESK_LOGIN`).
- O PIN vira um **passe de 15 minutos** assinado no servidor (HMAC com chave derivada de `STAFF_PIN_PEPPER`), devolvido
  à tela e guardado só na memória dela (header `X-Club-Operator`; some ao recarregar, ao fechar ou em "Encerrar
  atendimento"). O passe só vale para o mesmo restaurante e a mesma sessão do painel. Cada operação confere de novo no
  banco, no mesmo lote da gravação: pessoa ativa, mesmo PIN (trocar o PIN derruba o passe), papel permitido, sessão do
  painel válida, módulos Equipe e Clube ligados e Clube ativo. Os lançamentos ficam no nome de quem digitou o PIN.
- Rotas: `GET /api/v1/restaurant/club/desk` (quem pode atender), `POST .../desk/login` `{staffId,pin}` e as operações
  em `.../desk/{info,lookup,members,earn,redeem-code,redeem,reverse,members/{id}/history,members/{id}/message}`,
  todas com CSRF do painel. Sem migração. "Creditar" foi tratado como lançar pontos; bônus manual sem compra ou
  visita exigiria migração (o livro só aceita `AMOUNT` ou `VISIT`).

## Garantias técnicas

- Livro de pontos só acrescenta linhas (gatilhos impedem UPDATE/DELETE); saldo do cliente sempre igual a uma linha do livro (gatilho).
- Trava otimista por sequência do cliente: dois resgates simultâneos com o mesmo código, só um passa.
- Idempotência por operação: a mesma requisição repetida (rede caiu) não lança em dobro.
- Cada escrita revalida no mesmo lote a sessão do funcionário, o perfil, os módulos e o Clube ligado.
- Pontos vencidos saem por uma linha `EXPIRE`, gravada antes de qualquer operação ou pelo Cron diário.
- Isolamento: o restaurante vem sempre da sessão; nenhuma rota aceita `restaurant_id` do cliente.

## Dependências e atenção

- O módulo depende de **Equipe individual** (ligar o Clube liga a Equipe; desligar a Equipe desliga o Clube).
- Entrar no Clube (NFC ou balcão) exige `CUSTOMER_IDENTITY_LEGAL_APPROVED=true` no Worker, como a identificação de clientes. Consulta de saldo e pontos de quem já está cadastrado só precisam da `CUSTOMER_DATA_KEY`. Na homologação, a trava foi liberada pelo proprietário em 06/12/2026 (variável em `wrangler.homolog.toml`); na produção continua desligada.
- **Produção:** a migração 0031 entra na homologação. Enquanto não existir fluxo de backup de produção, a `main` não pode
  avançar além de `68dfaec` (o deploy de produção bloqueia migração pendente). Promover até `68dfaec` continua possível.

## Página do cliente: destaque da casa e botões (06/12/2026)

Pedido do proprietário após o primeiro teste:
- **Destaque da casa**: bloco com título (até 60) e subtítulo (até 120) acima dos botões do NFC, editado em
  /restaurante > Informações aos clientes. Guardado no mesmo JSON do conteúdo público (campo opcional `highlight`, sem migração).
  Foto opcional (`highlight.photoUrl`): link HTTPS de uma imagem já publicada, como a capa e as fotos do cardápio
  (o projeto não tem envio de arquivos; isso exigiria R2, que pede cartão). Validada como os links públicos (HTTPS, sem
  usuário/senha, sem localhost, até 500 caracteres). No NFC aparece no alto do cartão, 16:9; se a imagem falhar, some.
- **Botão próprio**: em Solicitações rápidas, cada item pode aparecer direto na lista do NFC (`featured`). Há o modelo
  "Pedir mais uma bebida". O pedido segue a mesma regra das solicitações rápidas (sem venda, prioridade Conta → Garçom → Rápidos).
- **Opções do botão próprio** (pedido do proprietário: "só como botão não resolve"): o restaurante escreve até 10 opções
  (uma por linha, 2 a 30 caracteres; o modelo de bebida já vem com Repetir a mesma bebida, Refrigerante, Cerveja, Água e Suco).
  No NFC, tocar no botão abre a lista; o cliente toca numa opção e a equipe recebe "Pedir mais uma bebida: Cerveja"
  (ou só a opção, se passar de 42 caracteres). Cada opção é um chamado à parte (id `<item>.o<n>`); a mesma opção pendente na
  mesa junta as pessoas, como os demais rápidos. Sem quantidade e sem valor: é chamado, não pedido. Sem migração (campo
  opcional `options` no catálogo, só público no botão próprio).
- **Clube**: cartão normal no fim da lista de botões.
