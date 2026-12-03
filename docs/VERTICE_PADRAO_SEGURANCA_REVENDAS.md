# Padrão de segurança Vértice — referência Revendas

Diretriz permanente do responsável (02/12/2026): novos desenvolvimentos devem seguir a arquitetura e a lógica de segurança do Orquestrador de Revendas, preservando as proteções e decisões específicas do Vértice. Não significa compartilhar bancos, segredos, domínios, ambientes ou substituir automaticamente contratos já aprovados.

## Contratos obrigatórios para novos módulos

- Backend modular: separar autenticação/guardas, domínio puro, rotas e persistência; reutilizar guardas comuns e autorizações existentes. Nunca confiar em restaurantId, papel, preço, situação financeira ou permissão enviados pelo cliente. Tenant vem do principal autenticado e é aplicado às queries e vínculos.
- Sessões revogáveis com tokens aleatórios de alta entropia, hash no banco e cookies HttpOnly/Secure; SameSite estrito quando compatível. Preservar os cookies e fluxos NFC legados e os prazos aprovados até migração deliberada e testada.
- Mutações autenticadas: origem explícita permitida + Fetch Metadata + token CSRF vinculado à sessão, somente em memória no frontend. Falha deve impedir a mutação. Autenticação PIN e pareamento têm proteção própria de origem, tentativas e dispositivo. Nenhuma operação sensível por GET.
- PIN/senha com KDF e salt, pepper quando previsto, limites de tentativas por origem e identidade; não enfraquecer as políticas atuais. MFA gerencial individual com TOTP, segredo criptografado, anti-replay, recuperação auditada e revogação; até implementação/aceite, manter ações dependentes de MFA bloqueadas.
- Revalidar estado do restaurante, conta, aparelho, funcionário, sessão e permissões em cada operação protegida. Aplicar entitlements com default OFF. Ações financeiras restritas ao caixa/gerência conforme requisitos congelados, sem overrides que burlem a regra.
- D1: parâmetros bind, FK por tenant, transações/condições atômicas e controle de versões; idempotência persistente nas operações repetíveis. Nenhuma fila offline de novos pedidos. Não liberar mesa com comanda/saldo pendente; manter legado quando módulo OFF.
- Proteção contra abuso: priorizar bindings de rate limit para tráfego público e usar fallback seguro existente; manter limites persistentes para autenticação. Evitar carga e escritas desnecessárias. Não copiar valores de cotas ou retenção de Revendas sem confrontar necessidades e decisões Vértice.
- Respostas protegidas sem cache, nosniff, política de referrer e anti-framing; avaliar CSP das páginas reais sem quebrar Worker, assets ou WS. Auditoria com IDs/códigos técnicos, nunca PIN, senha, token, segredo ou dados de clientes. Respeitar retenção LGPD do Vértice.
- CI obrigatório: testes unitários, HTTP/SQLite isolado, isolamento A/B, negativa de autorização/CSRF, revogação, regressões NFC/WS e E2E conforme escopo. Dependências auditadas. Não confundir testes sintéticos com prova remota.
- Deploy: branch/PR, checkpoint, backup real D1 cifrado independente + restore isolado comprovado antes de migrações remotas; credenciais separadas, preflight, smoke e rollback. Produção exige autorização. Free-first, nenhum upgrade sem aprovação.

## Adoção incremental

PR #107: primeiro incremento de CSRF e Fetch Metadata no módulo de equipe/aparelhos, guardas reutilizáveis em auth/requestSecurity.ts e anti-framing de JSON, sem migração. A extensão dos tokens CSRF às demais rotas legadas e catálogo, a proteção de cabeçalhos HTML/WS e o MFA individual ainda exigem implementação/testes. Não declarar paridade integral ou implantação até evidência. Preservar os fluxos legados; não fazer refatoração total. PRs de P3 em diante devem consumir os guardas aprovados antes de integrar.

Referências de código consultadas: Revendas main services/api/src/auth/{guards,sessions,ratelimit,totp,crypto}.ts, protection.ts, http.ts, audit.ts; docs/26-LGPD-E-REVISAO-PRODUCAO.md e docs/28-FECHAMENTO-TECNICO.md. O contexto vivo do Vértice e os documentos-mestre congelados prevalecem para escopo, status e decisões de produto.
