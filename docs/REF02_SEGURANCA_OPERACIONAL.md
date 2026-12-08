# REF-02 — auditoria de segurança operacional

08/12/2026 | Baseline publicada `0e99219f7203c5297706c9aded0b44927c6ff3b9` em homologação e produção. Branch candidata `feature/ref02-security-operational-2026-12-08`. Não é certificação nem declaração de ausência de vulnerabilidades.

## Evidência e achados

| Controle | Evidência verificada | Estado |
|---|---|---|
| Deploy e paridade | Main/homolog idênticas, deploy produção 48076277191 e homolog 48075546887 success; CI main 48076277196 success | Publicação confirmada; smoke anônimo |
| MFA administrativo | SEC01 #181 publicada, proprietário relatou reconfiguração concluída após recuperação autorizada. Rotação atômica, senha/fator, 10 códigos, sessões no código | Novo login independente, guarda de códigos não verificados |
| Tenant e HTTP | restaurantAuth/adminAuth/clientAuth, verticeStaffAuth, guardas de origem e CSRF nas rotas por escopo; CI executa testes SQL e HTTP negativos com fixtures | Evidência local; não afirmar que todas as rotas têm CSRF derivado ou auditoria exaustiva |
| WebSocket | Ambos os upgrades validam sessão/origem e destino interno; Hub valida tenant, sessão ativa, expiração e staff/device/módulo/permissões antes de transmitir, equipe só recebe invalidação | Revalidação no broadcast já vigente; lacuna: revogação sem evento pode manter socket ocioso aberto |
| Backup | 48073565856: export D1 homolog real, cifragem e restore local OK, artefato 16174946219 | Restore local comprovado; não é restore remoto nem backup produção |
| Access/WAF | Auditoria 48075546653 skipped; script security_audit41_readonly.mjs tem guardas de ambiente/GET, resultado conservador | Não verificado remotamente; executar auditoria somente homolog após promoção com prefixo previsto |
| Analytics | CF_ANALYTICS_READ_TOKEN e CF_ANALYTICS_ACCOUNT_ID opcionais; presença/escopo/uso não confirmado | Pendente |
| Disaster recovery | Runbook, testes SQL e restore local existentes | RPO/RTO reais, restore remoto separado e rollback remoto não demonstrados |

## Correção implementada (candidato, não publicada)

- Novo caminho interno do Durable Object `POST /revalidate`, não exposto pela API pública. Reutiliza a mesma validação de tenant/sessão/permissões do broadcast; não envia payload ou versão artificial e fecha sockets não autorizados com 1008. Sockets válidos permanecem abertos.
- Após gravação confirmada, Worker chama apenas DO do restaurante derivado da sessão ou do alvo admin autorizado, via waitUntil. Portal logout/revogação de sessão/revogação outras/troca de senha; reset admin, suspensão/arquivamento; staff logout, alteração de papel/desativação que revoga sessão, reset PIN, revogar aparelho, rotação MFA legada, módulo staff desligado e alteração de permissões. Eventos reais existentes continuam intactos.
- Notificação best-effort: falha de DO não desfaz a revogação do D1. Novas requisições são negadas pelos guardas existentes; próximo broadcast revalida. Não prometer fechamento instantâneo em falha de rede/DO, expiração passiva ou corrida de conexão. Não foi criado polling/cron adicional nem cache de autorização; uma revalidação adicional apenas por mutação pertinente.
- Testes novos: Hub com sessões válidas/revogadas/tenant cruzado, nenhum payload, revalidação agrupada, encaminhamento exclusivo para tenant, indisponibilidade do DO sem falhar a operação; teste HTTP real compilado de logout e replay com fixture D1 e DO. CI/browser do SHA candidato e prova remota ainda exigidos. Nenhuma migration/secret/UI/URL NFC alterada.

## Auditoria remota e critérios de saída

1. Após aprovação do SHA e backup real, fast-forward homolog com commit de cabeça iniciado por `audit(4.1): executar auditoria read-only Cloudflare homolog`. Workflow existente executa GET allowlist para token metadata, nomes de bindings, Access/apps/policies e rulesets; não imprime valores, políticas ou dados pessoais. Não mudar o manifesto histórico de lançamento para contornar guardas. Verificar o job e saída efetiva (não apenas status do workflow). Não confundir configuração da conta com WAF do domínio de produção; Access/WAF podem exigir revisão de escopo no dashboard.
2. Teste autenticado controlado em homolog com dois tenants fictícios e duas sessões: abrir painel e equipe, validar isolamento HTTP e WS, revogar sessão/aparelho e conferir encerramento 1008 e rejeição de novo acesso; testar concorrência/reconexão e permissão, sem tocar cliente real. Proprietário autoriza e cria credenciais fictícias localmente; nunca enviar cookies, PIN ou senhas em chat/logs. Registrar apenas PASS/FAIL, ambiente, timestamp e versão. Ausência dessas credenciais bloqueia prova remota autenticada, não é evidência de aprovação.
3. Inspeção somente leitura Cloudflare em produção pelo responsável: Access para superfícies administrativas conforme política, escopo de WAF e rate limit, MFA de conta, tokens com menor privilégio, Analytics opcional, uso/cotas e histórico. Não ativar Access global que bloqueie NFC/QR ou WS; não mudar configurações sem decisão. Registrar status e escopo, não valores de secrets.
4. DR: confirmar cópia independente cifrada e frase separada no cofre, backup de produção próprio (não homolog), recurso D1 independente autorizado e descarte/retensão; restore e prova de integridade/FK/isolamento, registrar RPO/RTO. Não restaurar base ativa; não provisionar recurso pago sem autorização.
5. Publicação somente pelo fluxo existente; REF-02 não pode ser marcado integralmente concluído até evidências remotas ou aceite formal do risco residual. Nenhum P0 demonstrado nesta revisão seletiva; não afirmar ausência de P0 no sistema inteiro.

Próximo: REF-03 inventário detalhado após validar candidato e classificar pendências. Ações remotas que exigem proprietário ou credenciais permanecem bloqueadas.


## Evidência posterior — publicação 08/12/2026

REF-02 publicada em homologação 48083875477 e produção 48085300569; CI main 48085300787 success. Backup real 48079435110 segunda execução, artefato 16178011927; navegador 48079157791 segunda execução success após timeout de NFC Firefox, causa não comprovada. Auditoria 48083875429 executou GET: token ativo, nomes das chaves admin/customer/staff presentes (valores não verificados), Access não confirmado, WAF não legível, MFA e zone WAF não verificados. Flag legal true consta nos dois TOMLs como var, não tratar ausência da lista de secrets como ausência da var. Deploy R05: Workers 1,8%, D1 leituras 1,5%, gravações 2,5% no snapshot; Time Travel consultável e histórico Worker disponível. Gate de auditoria continua BLOCKED_PENDING_EVIDENCE; sem teste WS autenticado/DR remoto. Nenhum restore em D1 ativo. O fechamento do socket depende de notificação best-effort. Ver [REF-03](REF03_INVENTARIO_ARQUITETURA.md).
