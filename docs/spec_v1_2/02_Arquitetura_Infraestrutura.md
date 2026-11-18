> **TOORU — MVP Atendimento para Restaurantes | Versão documental 1.2 | 17/11/2026**  
> **Situação:** especificação para revisão; **não** autoriza programação, criação de repositório, configuração de Cloudflare ou publicação.  
> **Legenda:** **[A]** aprovado nas rodadas; **[P]** proposta técnica aprovada conceitualmente, dependente de detalhamento/testes; **[V]** requer verificação externa ou prova; **[J]** requer validação jurídica.

# 02 — Arquitetura e infraestrutura

## 1. Visão lógica
Três frontends React/TypeScript (cliente, restaurante, admin) → HTTPS/Workers (API modular) → D1 (fonte de verdade). Durable Objects por restaurante distribuem eventos via WebSocket, com recuperação a partir de dados persistidos [P]. Cloudflare Pages para estáticos; GitHub privado e CI/CD com publicação manual [P].

## 2. Multi-tenancy
Uma unidade por restaurante [A]. Todas as operações privadas inferem `restaurant_id` da sessão autenticada; não confiar em identificador livremente informado pelo navegador. Índices compostos, chaves estrangeiras e verificações de tenant em todos os acessos [P].

## 3. Consistência
Persistir alteração de negócio e registro outbox atomicamente no D1; publicar posteriormente; reconciliar eventos perdidos; consumidores idempotentes; versão monotônica por restaurante. Confirmar a capacidade das operações condicionais em homologação. WebSocket não é fonte de verdade [P].

## 4. Ambientes
Local com dados fictícios; homologação com recursos/segredos isolados; produção com banco e credenciais independentes. Nenhuma publicação automática em produção [A]. Migrações compatíveis, backup anterior e rollback do código separado de recuperação de dados [P].

## 5. Disponibilidade e falhas
Falha WebSocket: sinalizar desconexão, retentar com backoff, sincronizar snapshot do D1. Falha D1: não confirmar gravação. Falha de internet: orientar atendimento convencional; não há modo offline [A]. Painel não deve reproduzir chamados obsoletos como novos sem deduplicação [P].

## 6. Observabilidade
Monitorar 5xx, falhas de escrita, tempo de API, conexões, fila outbox, uso Workers/D1/DO, resultados de backup. Evitar segredos e identificadores de sessão nos logs [P].

## 7. Viabilidade e custos [V]
Verificar documentação vigente, plano da conta, limites diários de Workers, D1, Durable Objects, conexões WebSocket, armazenamento e exportação de backup; testar 1 restaurante, até 3 operadores e carga simulada de clientes. Meta de custo mínimo, **sem garantia de R$0**. Validar disponibilidade e elegibilidade da WebSocket Hibernation API e D1 Time Travel antes da configuração.

## 8. Estrutura futura sugerida (não criada)
`apps/cliente`, `apps/restaurante`, `apps/admin`, `services/api`, `packages/ui`, `packages/types`, `packages/validation`, `database/migrations`, `tests`, `docs`.


---
**Atualização v1.2:** consultar o documento `14_NFC_URL_Fixa_Retencao_Mensal.md`, que prevalece sobre referências anteriores a QR rotativo e histórico móvel de 30 dias. Permanecem vigentes DEC-001–DEC-044 nos demais aspectos; DEC-045 e DEC-046 detalham e substituem as regras de identificação física e retenção operacional.


## Atualização v1.2 — endereços NFC e expurgo
O app público será acessado por URL HTTPS **imutável por tag física**, resolvida no backend por `public_tag_id` para mesa/restaurante e `access_epoch` interno revogável. A camada URL não é segredo de autenticação. A revalidação de sessão considera ocupação, bloqueio e epoch sem reprogramar a tag.
A rotina de expurgo mensal poderá usar agendamento Cloudflare, dependendo de cotas/compatibilidade a verificar; implementará o calendário por fuso do restaurante, retentativas e lotes pequenos. Nenhuma tarefa agendada ou infraestrutura foi criada.
