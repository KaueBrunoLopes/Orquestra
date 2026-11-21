# ORQUESTRA — Entrega 3.8-C: convite opcional para avaliação no Google

**Atualização 3.8-C2:** o convite voluntário passa a ser exibido **assim que o POST de solicitar a conta (BILL) for confirmado com sucesso**, mesmo com o chamado ainda PENDING. A tela substitui os cartões por uma transição animada de agradecimento. **Isso não representa pagamento, atendimento concluído ou mesa encerrada.** A equipe continua responsável por concluir a conta. Não há estrelas, comentários, incentivos, filtragem por satisfação ou contas Google armazenados no ORQUESTRA.

## Configuração

Em `/restaurante` → **Configurações → Convite para avaliar no Google**, operadores autenticados de cada restaurante podem ativar/desativar e salvar um link oficial obtido no Perfil da Empresa no Google.

- API autenticada `GET/PUT /api/v1/restaurant/google-review`, com validação restrita de HTTPS/hosts Google e `version` para conflitos entre operadores.
- Migração aditiva `database/migrations/0011_restaurant_google_reviews.sql`: `restaurant_google_review_settings` por `restaurant_id`, `enabled=0` por padrão, URL opcional, versão, horário. Sem modificações nas tabelas de tags, mesas, chamados ou sessões.
- A URL nunca aparece no GET público `/api/v1/public/tags/{publicTagId}`, nem em WebSocket ou eventos operacionais. Histórico de auditoria registra apenas `enabled` e número de versão, não o link nem dados de visitantes.
- Desabilitar oculta o convite para consultas posteriores. Sem link configurado, nada aparece.

## Experiência imediata (3.8-C2 — fluxo principal)

Quando o cliente toca em **Pedir a Conta**:

1. O mesmo `POST /api/v1/public/tags/{publicTagId}/requests` continua validando sessão, deduplicando o chamado BILL e registrando o pedido como PENDING. **Não há nova alteração no fechamento da mesa.**
2. Só após o POST responder com sucesso o navegador mostra, com animação suave, uma tela de agradecimento: “Obrigado pela sua presença!” e “Sua conta foi solicitada!”. A tela deixa claro que a equipe recebeu o pedido; não afirma que a conta já foi paga.
3. `GET /api/v1/public/tags/{publicTagId}/requests` retorna opcionalmente `reviewUrl`, **somente quando a sessão autenticada possui participação em um BILL PENDING/ATTENDED na própria ocupação**, o link do próprio restaurante está habilitado e foi validado. O endpoint público de metadados NFC continua sem esse link.
4. Se há link, um cartão de destaque pergunta **“Como foi a sua experiência?”**, com CTA **“Avaliar no Google”**. A avaliação continua voluntária, sem incentivos nem filtros de satisfação. Se não há link configurado, somente o agradecimento é mostrado.
5. Enquanto a conta permanece pendente, um controle secundário **“Voltar às opções de atendimento”** permite acessar as ações normais. O botão “Rever agradecimento e avaliação” reabre a tela. A leitura periódica não força o retorno ao agradecimento após o cliente dispensá-lo.
6. Se a página for recarregada durante BILL PENDING, o GET autenticado recupera a tela para aquele participante. Após a equipe concluir o BILL, o fluxo anterior de `410` e leitura `after-visit` continua como **fallback**, sem reativar a sessão revogada.

**Animações:** entrada do cartão, ícone e convite com movimento suave; respeito a `prefers-reduced-motion`, navegação por teclado, responsividade e contraste. A aparência deve ser revisada em dispositivo real antes do aceite.

## Gatilho de encerramento real

A conclusão posterior do `BILL` pela equipe **já** marca o chamado como ATTENDED, encerra `table_sessions` com `close_reason='BILL_COMPLETED'` e revoga `client_sessions`. O PR 3.8-C **não altera esse fluxo nem os direitos das sessões revogadas**.

Depois que a equipe concluir a conta, quando a página NFC **já aberta** recebe `410` na consulta periódica, ela mantém o estado encerrado e utiliza a seguinte leitura auxiliar **apenas como fallback pós-encerramento**:

`GET /api/v1/public/tags/{publicTagId}/after-visit`

A API só apresenta o link se TODAS as condições forem atendidas:

1. Cookie HttpOnly `tooru_client` conhecido (digest no D1); sem parâmetros de sessão fornecidos pelo visitante.
2. Sessão do cliente ligada à **mesma tag** permanente, `restaurant_id`, mesa e restaurante, com tag/estabelecimento ativos.
3. `table_sessions.close_reason='BILL_COMPLETED'`, `closed_at` real e `client_sessions.revoked_at` preenchido.
4. Chamado `BILL` daquela ocupação com `status='ATTENDED'` e `completed_at` preenchido.
5. Encerramento realizado há **no máximo 30 minutos**, sem aceitar horário futuro.
6. Configuração do mesmo restaurante habilitada com URL validada.

Se qualquer requisito falhar, responde `{eligible:false,reviewUrl:null}`; nenhuma permissão operacional é restaurada e não há escrita em banco. O cliente NÃO abre uma nova ocupação como consequência da consulta. Reabrir a URL NFC em nova visita segue o fluxo anterior: não traz o convite antigo para a nova sessão.

**Observação importante:** cookies são compartilhados entre abas do mesmo domínio. Se um cliente abrir outra mesa após a conclusão da conta, o cookie poderá ser substituído e o convite anterior não será exibido; isto evita vínculos cruzados entre visitas. Caso o visitante feche a página antes da equipe finalizar, não haverá convite enviado por outro canal, pois não coletamos dados de contato.

## UX e política Google

- Cartão de agradecimento com link externo **facultativo**: “Avaliar no Google”. Não há estrelas pré-selecionadas nem incentivo por avaliação.
- Link em nova aba, `rel="noopener noreferrer"` e `referrerPolicy="no-referrer"`. Sem Google OAuth e sem acesso aos dados da conta Google do visitante.
- Ajudar o restaurante a obter o link: Perfil da Empresa → Ler avaliações → Receber mais avaliações → Copiar link.
- A política oficial permite pedir avaliações genuínas, mas proíbe incentivos, pressão, filtro só de avaliações positivas e solicitação de conteúdo específico.
- Referências: https://support.google.com/business/answer/16816815 e https://support.google.com/contributionpolicy/answer/7400114

## Testes e invariantes

- Unitários: validação de links HTTPS Google, configurações, janela temporal, fechamento e revogação.
- SQLite: migração 0011, tenant A/B, concorrência de versão, FK/CHECK, exclusão de links entre tenants, cookie/tag e solicitação de conta PENDING não habilita convite; suspensão/tag bloqueada interrompe leitura; URL NFC preservada.
- Estáticos: GET público não revela URL, endpoint não chama `clientAuth` das sessões ativas nem `/open`, UI só apresenta convite no estado fechado.
- CI de homologação: Node, SQLite, typecheck e build.
- **Pendente aceite manual em homologação:** a) conta apenas solicitada → **agradecimento com convite quando configurado**, sem concluir mesa; b) conta concluída → agradecimento e convite quando configurado; c) sem link/desativado → sem convite; d) liberação manual → sem convite; e) cliente abriu outra mesa → sem link cruzado; f) encerramento antigo → sem convite; g) iPhone/Android, navegador, acessibilidade, link real do Perfil da Empresa; h) confirmar publicação da migração 0011 e do Worker.

## Proteções do ambiente

- `main` e produção permanecem intocados. PR isolado da `chore/homolog-cloudflare`.
- **Deploy seguro:** a migração 0011 deve ser aplicada **antes** do Worker que consulta a tabela, apenas ao D1 de homologação; CI/Worker não demonstram que a migração foi efetivamente publicada no Cloudflare.
- Não ativar automaticamente as proteções avançadas do GitHub ou integrar o PR #57. O proprietário decidiu adiar essa frente.
- Nenhum lançamento comercial até concluir a matriz de regressão e os gates críticos de produção. Não haverá piloto real: o primeiro restaurante entrará diretamente em produção, após homologação e liberação.
