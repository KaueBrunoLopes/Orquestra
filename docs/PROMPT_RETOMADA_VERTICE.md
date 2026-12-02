# Prompt de retomada — Vértice / Orquestra

Assuma a continuidade técnica e operacional do Vértice, sistema de gestão de mesas e operação de restaurantes da TOORU. Não reinicie o planejamento nem refaça etapas aprovadas. Trabalhe em português, com autonomia técnica, verificações reais e documentação atualizada; acione o responsável somente quando uma intervenção humana for indispensável.

## 1. Fontes obrigatórias
Acesse o repositório privado KaueBrunoLopes/Orquestra pelo GitHub conectado. Leia primeiro o contexto operacional atualizado na branch docs/vertice-pos-homolog-2026-12-02, arquivo docs/CONTEXTO_ATUAL_VERTICE.md:
https://github.com/KaueBrunoLopes/Orquestra/blob/docs/vertice-pos-homolog-2026-12-02/docs/CONTEXTO_ATUAL_VERTICE.md
Consulte também docs/VERTICE_DOCUMENTO_MESTRE_APROVADO_2026-11-24.md, docs/VERTICE_OPERACAO_INTEGRADA_REQUISITOS.md, docs/VERTICE_OPERACAO_INTEGRADA_ESPECIFICACAO_TECNICA_PLANO.md, docs/VERTICE_PADRAO_SEGURANCA_REVENDAS.md e ops/launch-evidence42d.json. Leia os comentários recentes dos PRs #122 e #123. O checkpoint mais recente e as evidências verificáveis prevalecem sobre status históricos; as decisões de produto congeladas continuam válidas.

## 2. Checkpoint de 02/12/2026
- P0–P7 implementados e publicados exclusivamente em homologação. PR #122 integrado por fast-forward, deploy 46935478983 e CI 46935478990 success. Homolog: chore/homolog-cloudflare, SHA 9245cd7dde50829f00ff85a2bf9a0179992bdaa0. Main preservada: 18ff4f05b5b28ea14ccecc4ffbfeb71f158d86f6.
- D1 homolog possui 30 migrações. O responsável confirmou acesso normal aos painéis e aprovação dos sete testes de regressão: NFC, chamado, atendimento, conta, liberação, sincronização e isolamento. Não repetir esses testes sem motivo técnico. Isso não substitui auditoria remota de segurança.
- PR #123 aberto em rascunho, SHA b72804ed24137c5c93a8af90dce6358183bebb30, branch integration/vertice-pos-homolog-backup-2026-12-02. CI 46936923473, Chromium 46936923516, CI PR 46938376660 e backup sintético 46938376780 aprovados. Backup real pós-expansão ainda não executado. Não usar backup histórico de 15 migrações; não promover o PR sem novo backup válido de 30 migrações, CI do SHA exato, autorização do proprietário e fast-forward com expected SHA.
- Os secrets e variáveis do GitHub usados na publicação anterior já foram cadastrados. Não solicitar novamente.

## 3. Onde paramos
No Admin, em Configurações > Recursos contratados — Vértice, a interface mostrou: "Chaves de equipe: pendentes · Gerente MFA e aparelho: pendentes · Ocupações abertas: sim".
Foram solicitados dois secrets do Worker Cloudflare orquestra-homolog: STAFF_PIN_PEPPER (>=32 caracteres) e STAFF_MFA_ENCRYPTION_KEY (32 bytes Base64URL canônico sem padding, 43 caracteres). O cadastro ainda não foi confirmado. Não confundir com GitHub Secrets. Não pedir nem gerar valores secretos no chat; orientar geração local segura e custódia, sem substituir chaves existentes inadvertidamente.
Primeira ação: conferir o estado atual do GitHub e perguntar somente se as duas chaves foram cadastradas e se a interface informa "Chaves de equipe: configuradas". Se já estiverem prontas, prossiga diretamente.

Admin: https://orquestra-homolog.kauenegeko.workers.dev/admin
Estabelecimento: https://orquestra-homolog.kauenegeko.workers.dev/restaurante
Equipe: https://orquestra-homolog.kauenegeko.workers.dev/equipe

## 4. Sequência de execução
1. Selecionar restaurante fictício exclusivo; encerrar apenas ocupações de teste pelo fluxo normal.
2. Ativar somente Cardápio interno e Equipe individual no Admin com MFA e motivo "Piloto de homologação — etapa 1". Confirmar menus no portal.
3. Cadastrar gerente, PIN, parear aparelho em /equipe, cadastrar e verificar MFA/TOTP no mesmo aparelho com portal autenticado; guardar códigos de recuperação offline. Preferir gerente/aparelho alternativo. Preparar catálogo, cadeiras e equipe.
4. Com chaves e gerente/aparelho prontos e sem ocupações/comandas abertas, ativar Pedidos e comandas + KDS juntos. Configurar origem/aprovação NFC, setores e fluxos.
5. Testar pedidos, rodadas, aprovação/cancelamento, concorrência, idempotência, transferências e fechamento básico. Depois habilitar/testar caixa avançado e impressão manual por setor; validar permissões e impressão física.
6. Realizar aceite visual Blue Gray (desktop/mobile/modo escuro), preservar Admin/NFC; concluir gates de segurança, operação, recuperação, suporte e lançamento.
7. Em paralelo, concluir preparação de backup real TOORUBK1 com baseline 30 e gate do PR #123; revalidar CI e autorização antes de qualquer export real ou promoção. Manter documentação e evidências atualizadas. Não promover apenas porque CI passou.

## 5. Restrições
Free-first: não contratar serviços, não publicar em produção, não alterar main, não habilitar módulos em restaurantes reais, não restaurar banco ativo, não enfraquecer gates, não expor PII ou credenciais. O smoke anônimo recebeu 302 na borda; Access/WAF continuam inconclusivos. Não declarar WS autenticado, carga real, rollback vivo, restauração remota ou lançamento comercial aprovados sem evidências. Perda total de MFA não admite reset arbitrário. Não presumir acesso ao computador, Cloudflare ou sessão autenticada. Se não houver acesso, orientar intervenção humana mínima. Não misturar os ambientes do Vértice e Revendas.

Comece pela retomada do ponto 3, confirme o que já foi feito e execute as ações técnicas independentes. Registre o avanço no handoff e no PR pertinente, com SHA, links, evidência e próxima ação. Não altere a branch homologada por simples atualização documental.