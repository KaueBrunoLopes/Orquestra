> **TOORU — MVP Atendimento para Restaurantes | Versão documental 1.2 | 17/11/2026**  
> **Situação:** especificação para revisão; **não** autoriza programação, criação de repositório, configuração de Cloudflare ou publicação.  
> **Legenda:** **[A]** aprovado nas rodadas; **[P]** proposta técnica aprovada conceitualmente, dependente de detalhamento/testes; **[V]** requer verificação externa ou prova; **[J]** requer validação jurídica.

# 01 — PRD e requisitos de produto

## 1. Objetivo e público
Plataforma SaaS multi-tenant de atendimento em mesas de restaurantes: cliente aproxima o celular de uma tag NFC com URL HTTPS permanente, sem cadastro para chamar garçom ou pedir a conta; equipe acompanha e conclui solicitações; TOORU administra restaurantes, mesas e tags NFC (QR opcional apontando para a mesma URL). Piloto com um restaurante e uma unidade física [A].

## 2. Escopo aprovado
**Cliente:** página mobile aberta por tag NFC (URL permanente), marca do restaurante, número da mesa, link externo do cardápio, chamar garçom, pedir conta, estados dos próprios chamados; sem cronômetro [A].
**Restaurante:** login operacional compartilhado, no máximo três sessões simultâneas, grade de mesas, cores verde (livre), azul (ocupada), vermelho (chamado pendente), fila com pedidos de conta antes de garçom, tempos visíveis à equipe, alertas visuais e som configurável (ligar/desligar e selecionar som), conclusão, liberação manual, histórico por mês calendário, acessível até o dia 4 do mês seguinte, e exportação CSV [A].
**TOORU:** contas individuais com MFA, cadastro/suspensão de restaurantes, mesas, marca, link de cardápio, tags NFC, bloqueio, redefinição de sessões sem alteração da URL, credenciais e auditoria [A]. Somente TOORU edita identidade visual e cardápio [A].

## 3. Exclusões
Pagamento, pedidos de cozinha, estoque, mapa de salão, aplicativo nativo, Web Push, modo offline, relatórios avançados, integração com PDV [A].

## 4. Requisitos rastreáveis
| ID | Requisito | Aceite mínimo |
|---|---|---|
| RF-01 | Abrir URL da tag NFC inicia ou reutiliza ocupação | GET/previews não ocupam; inicialização real efetua POST |
| RF-02 | Vários dispositivos na mesa | Uma ocupação; cada dispositivo vê apenas chamados associados |
| RF-03 | Solicitar garçom/conta | Um chamado pendente por tipo/ocupação, idempotente |
| RF-04 | Prioridade de conta | Pedidos de conta antes de garçom; FIFO dentro de cada tipo |
| RF-05 | Concluir conta | Transação encerra conta, demais pendências e ocupação |
| RF-06 | Liberar manualmente | Equipe autenticada, confirmação e motivo de encerramento |
| RF-07 | Bloquear mesa | TOORU revoga clientes, encerra chamados e impede novas operações |
| RF-08 | Redefinir acesso da tag NFC | URL física permanece idêntica; revoga sessões, encerra pendências e libera mesa |
| RF-09 | Alertas | Visual sempre; som opcional, escolha de som; ativação pelo usuário |
| RF-10 | Reconexão | Estado sincronizado do banco; não confirmar ações não persistidas |
| RF-11 | Histórico | Consulta e CSV por mês calendário; expurgo dos chamados do mês anterior a partir do dia 5 do mês seguinte, por restaurante |
| RF-12 | Sessões equipe | Até 3, 24h máximas, aviso 15min antes; quarto login bloqueado |
| RF-13 | Admin | MFA individual, auditoria e segregação de acesso |
| RF-14 | URL de cada tag NFC permanente | Mesmo identificador público para aquela tag durante seu uso; não regravar a tag em redefinições lógicas |
| RF-15 | Retenção mensal de chamados | Ao chegar dia 5 no fuso do restaurante, excluir em lotes chamados fechados do mês calendário anterior; preservar os pendentes |

## 5. Métricas de aceite propostas [P]
Nenhum chamado persistido desaparece após reconexão; zero duplicidades indevidas; zero acessos cruzados entre restaurantes; teste de recuperação bem-sucedido; latência p95 de criação/propagação <=2 s em condições de teste documentadas. São metas de homologação, não garantias.

## 6. Condições de piloto
Simulação interna, homologação, validação de segurança, documentação, aprovação manual e só então um restaurante real [A].


---
**Atualização v1.2:** consultar o documento `14_NFC_URL_Fixa_Retencao_Mensal.md`, que prevalece sobre referências anteriores a QR rotativo e histórico móvel de 30 dias. Permanecem vigentes DEC-001–DEC-044 nos demais aspectos; DEC-045 e DEC-046 detalham e substituem as regras de identificação física e retenção operacional.


## 7. Mudança normativa v1.2 — NFC e calendário [A]
A tag NFC é o acesso físico principal, não um QR Code. Um eventual QR impresso é apenas alternativa visual com a **mesma URL permanente** da tag correspondente. A redefinição de acesso revoga credenciais de sessão, **não** o identificador público da tag. O relatório/histórico de um mês calendário fica disponível até o dia 4 do mês seguinte, e o expurgo inicia no dia 5; registros ainda pendentes não podem ser apagados. Auditoria de segurança continua com retenção independente de 30 dias [A].
