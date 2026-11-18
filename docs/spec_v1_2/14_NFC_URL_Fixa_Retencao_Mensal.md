# 14 — Emenda normativa: NFC com URL imutável e retenção mensal de chamados

**Versão:** 1.2 — 17/11/2026  
**Natureza:** aprovação dos requisitos DEC-045 e DEC-046; proposta de concretização técnica [PR]; **não é autorização para programar**.

## 1. Decisões novas e precedência

**DEC-045 [A] — NFC permanente:** o cliente aproxima o celular de uma **tag NFC**. A tag contém um link HTTPS estável, único e **fixo por tag**, que não deve mudar em reaberturas de mesa, fim de atendimento, bloqueio/desbloqueio ou redefinição lógica de sessão. O QR Code não é o meio principal; se adotado como alternativa visual, leva exatamente ao **mesmo link**.

**DEC-046 [A] — Calendário mensal:** históricos dos chamados são organizados por **mês corrido**. A limpeza dos registros de um mês começa **a partir do dia 5 do mês seguinte**. Exemplo: chamados de janeiro podem ser consultados/exportados até 4 de fevereiro; a partir de 5 de fevereiro inicia-se a exclusão. Isso **substitui** a regra de janela móvel de 30 dias para histórico de chamados. **Não substitui** a retenção de 30 dias de logs de segurança/auditoria (DEC-042).

## 2. Fluxo NFC proposto [PA/PR]

1. TOORU cadastra o restaurante e a mesa.
2. TOORU cadastra uma tag física, atribuindo um identificador público aleatório permanente (`publicTagId`).
3. O link canônico é gravado uma vez: `https://<dominio-canônico>/t/<publicTagId>`; nenhuma senha ou segredo deve estar na tag.
4. O cliente aproxima o aparelho; o sistema operacional abre a URL via navegador, sem dependência de API Web NFC.
5. `GET` obtém dados públicos da mesa **sem criar ocupação**. Após abertura efetiva da aplicação visível, `POST /open` abre ou reutiliza ocupação; credencial anônima fica no cookie do cliente.
6. O restaurante recebe os chamados pelo fluxo de eventos previsto; os chamados do cliente são limitados aos de seus participantes autorizados.
7. Ao concluir pedido de conta, liberar ou redefinir acesso, são revogadas sessões e encerrados chamados/ocupação, mas **o link gravado na tag continua idêntico**.
8. No próximo toque, a mesma URL abre uma **nova** ocupação, se mesa/tag estiverem habilitadas.

## 3. Redefinição de acesso ≠ troca do link

A antiga função “renovar QR Code” muda de significado: **redefinir acesso da tag** = invalidar credenciais antigas e versão interna (`access_epoch`), encerrar sessão ocupacional e seus chamados. Não gera nem grava novo URL. Mantém compatibilidade com DEC-033 no efeito operacional de revogar/release, corrigindo a parte incompatível de trocar link.

**Bloqueio:** desabilitar `publicTagId`, revogar sessões e encerrar operação. Ao desbloquear, **a mesma URL** funciona novamente.

**Perda, troca ou clonagem de tag:** se a URL da tag for copiada, original e cópia são indistinguíveis ao servidor. Redefinir `access_epoch` não remove a possibilidade de usar a URL copiada: ela ainda dá acesso público e pode abrir nova sessão. Suspender `publicTagId` bloqueia **ambas**. Uma tag física de reposição pode ter seu **próprio novo link**; isso não muda o link da tag antiga, que fica desativada. Prova física criptográfica exige tags especiais e arquitetura diferente — fora do MVP.

## 4. Desenho de dados [PA/PR]

- `nfc_tags`: ID interno; `restaurant_id`, `table_id`, `public_tag_id UNIQUE` imutável, `status`, `created_at`, `disabled_at`. Uma mesa pode ter 1:N tags.
- `tables`: `access_epoch` e estado operacional separados da URL permanente; não armazenar token rotativo como identificador da tag.
- `client_sessions`: credencial opaca com digest, vínculo a mesa/ocupação e `access_epoch` atual. Revogada após conclusão da conta, liberação, bloqueio ou redefinição.
- `service_requests`: `created_at` UTC e `retention_month` no fuso da unidade, em formato `YYYY-MM`. Relatórios usam o mês da **abertura** do chamado, não a data de fechamento.
- `request_participants` / `request_events`: removidos em integridade referencial junto com chamado elegível ao expurgo.
- `audit_logs`: expurgo **independente** a 30 dias do evento, sem depender do mês de chamados.

## 5. Política mensal detalhada [PA/PR]

**Interpretação operacional proposta:** programar primeira tentativa dia **5 às 03h** no fuso IANA do restaurante, mais retentativas seguras em caso de falha. O calendário é por restaurante, não por UTC global; armazenar instantes em UTC.

| Mês dos chamados (`created_at` local) | Visível/exportável até | Expurgo começa em |
|---|---|---|
| Janeiro/2027 | 04/02/2027 | 05/02/2027 |
| Fevereiro/2027 | 04/03/2027 | 05/03/2027 |
| Dezembro/2027 | 04/01/2028 | 05/01/2028 |

**Exceção obrigatória:** jamais excluir chamados ainda `PENDING`. Quando encerrados após a data de elegibilidade, serão apagados em próxima varredura. A página de operação ativa e a fila de pendências não dependem do histórico mensal.

**Exportação:** seleção por `month=YYYY-MM`. Antes do dia 5, o restaurante pode baixar CSV do mês anterior; depois, o sistema não promete recuperação dos dados expurgados. Informar claramente o prazo na interface. Não criar arquivo histórico permanente automático sem decisão adicional.

**Controles técnicos propostos:** execução agendada idempotente, lote limitado, registro de falhas/retry, exclusão de dependências de modo consistente, testes de virada de mês/ano e fevereiro; backup/restore precisa respeitar vencimento mensal e nunca ressuscitar sessões revogadas. Rever prazo legal de tratamento com profissional habilitado [J].

## 6. UI e contratos impactados

- Cliente: fluxo principal por toque NFC e URL HTTPS. Mensagem de erro de tag bloqueada; não exigir novo endereço após cada atendimento.
- Restaurante: histórico com seletor de mês; botão CSV por mês, aviso “Histórico do mês disponível até dia 4 do mês seguinte”.
- Admin: cadastro de tags, mostrar URL fixa e estado; botões “Bloquear tag” e “Redefinir acesso” com confirmação que **o link não mudará**.
- API pública: `GET /api/v1/public/tags/{publicTagId}` e `POST /api/v1/public/tags/{publicTagId}/open` [PR].
- API admin: `POST /api/v1/admin/tags/{id}/reset-access`; `POST /api/v1/admin/tags/{id}/block` [PR].
- Histórico: `GET /api/v1/restaurant/history?month=YYYY-MM` e `GET /api/v1/restaurant/history/export.csv?month=YYYY-MM` [PR].

## 7. Critérios de aceite antes do piloto [V]

1. Conferir que a tag funciona em dispositivos iOS/Android reais, inclusive após revogar sessões, reconectar e reiniciar painel.
2. Confirmar mesma URL e mesmo identificador após múltiplas redefinições, bloqueios temporários e reaberturas.
3. Reconhecer risco residual de clone/URL compartilhada; política de bloqueio e substituição documentada, sem alegar que reset resolve clonagem.
4. Confirmar calendário da limpeza e relatórios em fuso do restaurante, inclusive quando chamado atravessa meses, meses de 28/29/30/31 dias e virada de ano.
5. Demonstrar que nenhum `PENDING` foi apagado, e que `service_requests`/`request_events`/`request_participants` são apagados com consistência quando elegíveis.
6. Validar que histórico é exportável até dia 4 e ausente após a limpeza de dia 5; auditoria permanece regida por 30 dias móveis.
7. Validar que restauração de backup não ressuscita dados mensalmente expurgados ou acessos já revogados.
8. Aprovar domínio canônico permanente e política de manutenção/redirecionamento, pois a mudança de domínio físico quebraria os links gravados.

## 8. Verificações ainda pendentes

- **V17:** compatibilidade de leitura NFC e configuração física da tag em aparelhos reais; alternativa visual, contraste e acessibilidade.
- **V18:** operação agendada, lotes, data local, reexecução, consistência e integridade do expurgo mensal.
- **V19:** domínio canônico, manutenção de longo prazo e risco de clonagem da URL pública; se for necessário provar presença física, reavaliar tipo de tag e modelo de ameaça.
- **V20:** disponibilidade/cotas/custo do agendador Cloudflare, restauração de backup e política de exclusão com validação jurídica.
- **Existentes:** OpenAPI formal, DDL e migrações, protótipos, MFA, testes de carga, conta Cloudflare, termos/LGPD e aceites de implantação.

**Não existe código da aplicação neste documento. Não há alteração em GitHub, Cloudflare ou tags físicas.**
