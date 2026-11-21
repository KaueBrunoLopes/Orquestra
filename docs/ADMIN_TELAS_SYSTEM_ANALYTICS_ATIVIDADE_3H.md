# ORQUESTRA — Admin: Gestão, System Analytics, Configurações e movimento de restaurantes

**Escopo:** somente `/admin`, branch `chore/homolog-cloudflare` após PR/CI.
Sem alterações em `main`, operação dos restaurantes, tags NFC, segurança/MFA,
contratos ou plano Cloudflare.

## Navegação
- **Gestão de restaurantes** (página inicial): cartões de indicadores gerais,
  catálogo pesquisável, filtro Ativos/Suspensos, paginação, botão Gerenciar.
- **System Analytics:** verificações de plataforma, consumo da conta Cloudflare
  (Workers/D1), alertas e auditoria administrativa, sem misturar cadastro.
- **Configurações:** novo restaurante, contato institucional TOORU, ferramentas
  administrativas, códigos de recuperação sob novo TOTP.
- **Restaurantes** no menu lateral: botão expansível/retrátil, fechado por padrão.
  A lista rápida permanece limitada aos primeiros 200; catálogo independente
  continua pesquisável e paginado para alcançar os demais.
- O portal do restaurante pode ser aberto pela área de ferramentas, sem modificar
  a rota do operador.

## Status de movimento 3h (não confundir com situação administrativa)
São **dois atributos distintos**:
- **Ativo/Suspenso:** permissão administrativa atual de atender.
- **Em serviço/Inativo:** leitura indireta de movimento conforme último chamado
  criado (garçom, conta ou solicitação rápida) nos últimos **180 minutos**.
  A partir de 3h sem novo chamado: **Inativo**. Suspensos exibem **Suspenso**
  independentemente de histórico. Datas inválidas: **Indeterminado**.
- Nenhum chamado retido no período disponível: **Inativo**, sem inferir abertura,
  fechamento, ocupação, login, WebSocket ou disponibilidade real do restaurante.
  Atenção: um restaurante pode estar funcionando normalmente e ainda não ter
  recebido chamado; o rótulo não deve ser usado para cobrança ou SLA.
- A consulta do último chamado inclui `service_requests` e `quick_requests`
  com `MAX(created_at)`; quaisquer status (pendente, atendido, encerrado)
  entram porque a regra mede a **criação de chamados**, não seu atendimento.
- A política de retenção já existente pode eliminar registros antigos; a tela
  informa que a data do último chamado pode estar indisponível.

## Custo e escalabilidade
- A API MFA já existente `GET /api/v1/admin/restaurants/catalog` acrescenta
  **dois cálculos escalares** para cada restaurante na página, com 10 por vez.
  Nenhuma escrita, nova tabela, migration, Cron, Durable Object, notificação,
  nova conexão WebSocket ou disparo em cada restaurante.
- O catálogo atualiza na navegação, filtros, clique manual e **no máximo uma vez
  a cada cinco minutos enquanto a página Gestão estiver visível**.
  Não há atualização periódica se o Admin estiver em outra tela/aba oculta.
- Não existe custo fixo de fundo para marcar status após 3h: o rótulo é
  calculado quando os dados são lidos pelo Admin. O consumo é proporcional
  às consultas do Admin e ao volume de histórico retido, não à passagem do tempo.
- Os índices existentes cobrem `restaurant_id` nas tabelas de chamados.
  Se o volume crescer significativamente, avaliar perfil de consulta D1 e
  adicionar índices compostos `(restaurant_id,created_at)` de forma controlada.
- Acompanhar `rowsRead` e limites de D1 do Free no próprio System Analytics.
  Não se promete custo zero, mas a estratégia evita polling por restaurante
  ou jobs periódicos que escalam com a quantidade de clientes.

## Gates
- [x] Navegação por estado com três páginas mutuamente exclusivas.
- [x] Preservar ferramentas de auditoria, MFA, reset de senha, criação de restaurante
      e proteção contra perda de edição não salva.
- [x] Indicador operacional sem alterar o atributo de suspensão/ativação.
- [x] Testes do limite exato de 3h e últimos chamados convencionais/rápidos,
      SQL sintético e isolamento do catálogo por MFA.
- [ ] CI verde e deploy na homologação.
- [ ] Verificação visual e funcional em desktop/mobile (claro e escuro).
- [ ] Conferir rótulos com horários reais do D1 na homologação antes de afirmar
      o status como validado operacionalmente.

**Importante:** “Em serviço” aqui quer dizer **houve chamado recente**. Um
indicador real de presença online exigiria outra definição (heartbeat/sessão),
com mais operações; não foi solicitado.
