# ORQUESTRA — Pacote 1.1 + ID 07 | Plano de implementação, regressão e integridade

**Data:** 20/11/2026. **Base de alteração:** `chore/homolog-cloudflare` no commit `e0cb272c299185814033133a30c01e00e9f708bc`.
**Ambiente-alvo:** homologação `orquestra-homolog`. **Fora do escopo:** `main`, produção, `TOORU_LP`, DNS, Workers externos, migrações D1, design, pagamentos, cardápio e limites de sessões.

## Entregas delimitadas

| Item | Problema confirmado | Alteração localizada | Critério funcional |
|---|---|---|---|
| #14 | Admin e Restaurante com o mesmo título `TOORU | Atendimento` | `apps/web/src/main.tsx` define o título pelo caminho e `index.html` fornece título de carregamento seguro | `/admin`, `/restaurante` e `/t/:tag` distinguíveis, sem revelar o ID NFC ou PII no título |
| #15 | Tags da mesma ocupação compartilham um chamado mas não mostram aviso compartilhado | Mesmo `GET /public/tags/:id/requests` retorna `tableWaiterPending` (booleano) limitado por `clientAuth` e `restaurant_id/table_session_id`; frontend consulta visível a cada 10 s e confirma resposta do POST | Exatamente **um chamado WAITER por ocupação**; segundo celular informa que garçom já foi solicitado; após concluir, volta a permitir outro chamado |
| #16 | Suspensão/reativação requer F5 | `clientSessionRevocationCode` distingue suspensão reversível de encerramento definitivo; NFC limpa `opening.current` no `finally`, reabre **nova** sessão após detectar reativação e invalida respostas antigas de sincronização | Tags recuperam automaticamente em até um ciclo de 10 s quando a aba está visível e conectada; encerramento por conta/liberação não reabre sozinho |
| ID 07 | Fila sem duração de espera | Temporizador de **5 s somente no navegador do restaurante**, com diferença entre hora local e `serverTime` do último snapshot D1; calcula duração do `created_at` original | Duração positiva e crescente até atendimento; sem alterar ordem/prioridade ou escrever no banco |

## Proteções fundamentais

1. **Nenhuma migração SQL.** Todo o estado WAITER usa o índice e a deduplicação já existentes; o endpoint responde somente um booleano agregado além da lista privada do solicitante. Não divulga ID/participante de outro cliente.
2. **Não muda NFC físico.** URLs, IDs, epocas, tags retiradas, condições de bloqueio, autenticação por tag, cookies, limites e idempotência permanecem inalterados.
3. **Não ressuscitar sessões.** Depois da suspensão, um novo `POST /open` em tag válida cria uma sessão com epoch atual; sessão revogada permanece revogada. `TABLE_MANUALLY_RELEASED` e `BILL_COMPLETED` continuam estados terminais.
4. **Isolamento SaaS.** Sinal de garçom é calculado apenas para o `restaurant_id` e a ocupação autenticados pelo token da tag. Nenhum cliente acessa a fila operacional ou outro restaurante.
5. **Desempenho.** GET de status é o mesmo endpoint de pedidos, sem rota adicional nem WebSocket de cliente. A consulta de solicitações está limitada a abas ativas e online, em ciclo de 10 s; metadata mantém 20 s em operação normal e usa ciclo de 10 s apenas durante bloqueio. Temporizador do restaurante é exclusivamente visual, sem novas requisições.
6. **Painel e design.** A fila segue priorizando BILL antes de WAITER, permanece com mesma estrutura e classes CSS, sem alteração de folha de estilos, marca, cores e navegação.
7. **Não confundir duas abas com dois dispositivos.** Cookies do cliente são compartilhados entre abas do mesmo navegador; o teste multi-tag deve usar **navegadores/perfis ou aparelhos distintos**, conforme limite conhecido do MVP.
8. **Indisponibilidade real:** se não houver rede, Access negar ou uma tag permanecer bloqueada, não simular reativação bem-sucedida; apresentar a situação e tentar novamente quando permitido.

## Ordem controlada de implantação

1. Criar branch isolada com base no commit da homologação; conferir diff e arquivos autorizados.
2. Implementar mudanças localizadas de título, classificação de bloqueio, sinal agregado por ocupação e temporizador do navegador.
3. Incluir testes Node e SQLite em CI e **pré-deploy**. Manter testes anteriores do P1 e dos fluxos de atendimento.
4. Revisar diff final: nenhuma modificação em CSS, D1, Cloudflare secrets, rota de pagamentos, domínios, `main`, produção ou projetos TOORU.
5. Requisito para merge: todos os jobs do commit final em verde e revisão de risco de autenticação, deduplicação, fallback offline e respostas fora de ordem.
6. Mesclar PR somente na branch `chore/homolog-cloudflare`; deploy automático é habilitado ali. Verificar que o Worker novo foi publicado corretamente e que D1 não recebeu migrações.
7. Executar **apenas quatro jornadas de aceite**: (a) títulos; (b) duas tags/um garçom; (c) suspensão e reativação sem F5; (d) contador em fila com abertura/conclusão. Registrar data, screenshots sanitizadas e estado.
8. Em caso de regressão, reverter a versão do Worker para a versão anterior (ou revert do PR) e revalidar; não tocar no D1. Nenhum merge em `main` sem autorização.

## Matriz de regressão direcionada

- **ADM:** MFA e códigos de recuperação; suspensão/ativação; bloqueio individual de tag, bloqueio geral da mesa e URL permanente.
- **NFC:** dois dispositivos em tags da mesma ocupação, uma tag bloqueada e outra ativa, tag aposentada, mesa encerrada por conta e liberação manual.
- **RESTAURANTE:** 1 chamado WAITER apesar de dois POSTs, BILL independente e prioritário; fila após atender, reconexão WebSocket, áudio e histórico CSV.
- **SEGURANÇA:** requests de outro tenant/mesa e tokens revogados negados; GET agregado não informa dados ou IDs de outro cliente.
- **TEMPO:** 0 segundos, minutos, duração maior que 1 hora, relógio do aparelho adiantado/atrasado, dados inválidos, atendimento concluído e retomada de aba.

## Limites do parecer

CI verde garante **os testes automatizados executados**, não ausência absoluta de defeitos. Testes SQLite não substituem E2E Cloudflare. Portal protegido por Cloudflare Access exige usuário autorizado para a rodada manual; não solicitar senhas/MFA no chat, não inserir tokens em GitHub ou logs.

**Status de trabalho:** implementação em branch isolada; aprovar somente após evidência de CI, deploy e jornadas autenticadas. As issues #14–#16 devem ser encerradas apenas quando os critérios de aceite correspondentes estiverem comprovados.
