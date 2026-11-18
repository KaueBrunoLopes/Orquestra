> **TOORU — MVP Atendimento para Restaurantes | Versão documental 1.2 | 17/11/2026**  
> **Situação:** especificação para revisão; **não** autoriza programação, criação de repositório, configuração de Cloudflare ou publicação.  
> **Legenda:** **[A]** aprovado nas rodadas; **[P]** proposta técnica aprovada conceitualmente, dependente de detalhamento/testes; **[V]** requer verificação externa ou prova; **[J]** requer validação jurídica.

# 06 — Plano de testes e homologação

## 1. Estratégia
Unitários (regras), integração (D1/Workers/DO), ponta a ponta (3 interfaces), segurança, acessibilidade, desempenho e recuperação. Ferramentas propostas: Vitest, Playwright, Wrangler e ferramenta de carga controlada [P].

## 2. Casos prioritários
| ID | Cenário | Resultado esperado |
|---|---|---|
| CT-01 | GET/preview da URL da tag NFC | Não ocupa mesa |
| CT-02 | Dois acessos simultâneos | Uma ocupação, duas sessões anônimas |
| CT-03 | Dois chamados mesmo tipo simultâneos | Um pedido operacional, participantes autorizados |
| CT-04 | Cliente consulta chamado alheio | Negado |
| CT-05 | Pedido de conta + garçom | Ambos podem coexistir |
| CT-06 | Atender conta | Encerra pendências e libera atomicamente |
| CT-07 | Liberação manual | Confirmação, motivo e revogação |
| CT-08 | Redefinir acesso/bloquear tag NFC | Revoga sessões e encerra ocupação sem modificar a URL fixa |
| CT-09 | Dois operadores concluem mesmo pedido | Uma transição efetiva |
| CT-10 | WebSocket cai | Aviso, reconexão, snapshot consistente |
| CT-11 | Quarto login | Bloqueado, orientação para encerrar sessão |
| CT-12 | Sessão 24h | Aviso 15min antes e expiração efetiva |
| CT-13 | Tenant A acessa tenant B | Negado em todas as rotas e eventos |
| CT-14 | Exportação CSV | Somente registros do tenant/mês calendário ainda retido, sem fórmula ativa |
| CT-15 | Backup/restauração | Recuperação isolada, integridade verificada |
| CT-16 | Alerta sonoro bloqueado | Alerta visual continua funcional |
| CT-17 | Reabrir mesma tag após encerrar conta | Mesma URL; nova ocupação/sessão autorizada |
| CT-18 | Reconfigurar acesso NFC | Link imutável; credenciais antigas revogadas |
| CT-19 | Tag copiada em segundo aparelho | Reconhecer risco de acesso remoto, aplicar controles de abuso; não alegar autenticação física |
| CT-20 | Virada do mês | Janeiro fica visível até 04/02, inicia expurgo 05/02 no fuso da unidade |
| CT-21 | Chamado aberto no mês anterior e ainda pendente no dia 5 | Não excluir; após encerramento, excluir em varredura elegível |
| CT-22 | Falha na rotina mensal | Reexecução idempotente sem apagar chamados atuais nem pendentes |
| CT-23 | Histórico/CSV após expurgo | Não exibir registros removidos; exportação respeita mês e tenant |
| CT-24 | Restauração do backup de mês anterior | Reaplicar expurgo; não ressuscitar logs e credenciais inválidas |
| CT-25 | Leitura NFC em iOS e Android | Validar leitura real por toque, HTTPS e alternativa acessível |

## 3. Carga preliminar [P]
Simular até 30 mesas, 3 operadores e múltiplos clientes concorrentes; aumentar progressivamente a carga. Medir p95 de criação/atualização (meta preliminar <=2 s), erros, D1 reads/writes, DO duração, reconexões e consumo. Metas não são capacidade comprovada.

## 4. Portões de aprovação
Sem falhas críticas de segurança; zero duplicidade indevida; nenhuma perda de pedido persistido após reconexão; isolamento comprovado; recuperação de backup testada; manual disponível; homologação aprovada; autorização manual para publicação [A/P].

## 5. Sequência piloto
1. Simulação interna. 2. Homologação com evidências. 3. Autorização expressa. 4. Um restaurante real, acompanhamento e coleta de feedback [A].

## 6. Evidências necessárias [V]
Relatórios de testes, vídeos/capturas de fluxos, logs sanitizados, medição de latência, resultado de restore, lista de defeitos e aceite assinado. **Nenhum teste executado nesta fase documental.**


---
**Atualização v1.2:** consultar o documento `14_NFC_URL_Fixa_Retencao_Mensal.md`, que prevalece sobre referências anteriores a QR rotativo e histórico móvel de 30 dias. Permanecem vigentes DEC-001–DEC-044 nos demais aspectos; DEC-045 e DEC-046 detalham e substituem as regras de identificação física e retenção operacional.


## 7. Testes normativos v1.2
São casos obrigatórios, não executados. Validar especificamente 28–31 dias, meses de fevereiro de 28/29 dias, virada de ano e fuso configurado. Ex.: chamados de janeiro de 2027 ficam consultáveis até 04/02/2027 e tornam-se elegíveis à limpeza a partir de 05/02/2027, não após 30 dias de cada chamado.
