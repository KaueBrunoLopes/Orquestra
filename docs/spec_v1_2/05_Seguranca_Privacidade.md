> **TOORU — MVP Atendimento para Restaurantes | Versão documental 1.2 | 17/11/2026**  
> **Situação:** especificação para revisão; **não** autoriza programação, criação de repositório, configuração de Cloudflare ou publicação.  
> **Legenda:** **[A]** aprovado nas rodadas; **[P]** proposta técnica aprovada conceitualmente, dependente de detalhamento/testes; **[V]** requer verificação externa ou prova; **[J]** requer validação jurídica.

# 05 — Segurança, privacidade e LGPD

## 1. Identidades
Cliente: URL pública permanente de tag NFC e sessão anônima por navegador, restrita à ocupação e participantes. Restaurante: senha forte compartilhada e sessões opacas independentes, máximo 3, validade absoluta 24h, aviso 15min antes, quarto acesso bloqueado. TOORU: administradores individuais com MFA obrigatório (TOTP recomendado) e códigos de recuperação [A/P].

## 2. Controles
Cookies HttpOnly/Secure/SameSite apropriado; proteção CSRF; hash moderno de senhas; rate limiting; bloqueio de tentativas; segredos fora do repositório; MFA de recuperação; revogação no servidor; auditoria de ações privilegiadas. Não guardar credenciais em localStorage nem em logs [P].

## 3. Ameaças e mitigação
- Cópia da URL NFC: identificador persistente, limites de requisição, bloqueio e renovação de **credenciais de sessão**, nunca da URL; não comprova presença física. Uma tag clonada com URL idêntica é indistinguível da original para o backend.
- Pré-visualização: GET sem efeito colateral; POST após inicialização do aplicativo; robôs JS continuam risco residual.
- IDOR/tenant crossing: autorização por contexto autenticado e FKs/consultas vinculadas ao restaurante.
- Corrida: transações, índices únicos, idempotência.
- CSV injection: neutralização de células iniciadas por operadores de fórmula e validação de encoding.
- WebSocket: autenticar, verificar sessão, limitar conexões e eventos.
- XSS/CSRF: escape, CSP, cookies apropriados, tokens quando necessários.
- Acesso indevido administrativo: MFA, princípio do menor privilégio e logs.

## 4. Retenção
Histórico de chamados: mês calendário de criação, expurgo a partir do dia 5 do mês seguinte [A], preservando pendentes; logs de auditoria: janela móvel de 30 dias [A]; backup diário com retenção inicial proposta de 7 dias [P]; teste mensal [A]. Definir exclusão/anonimização automática e tratamento de restauração para não reintroduzir dados expirados. Evitar IP e identificadores além do necessário [P].

## 5. Papéis LGPD [J]
Restaurante poderá ser controlador dos dados tratados para atendimento; TOORU poderá ser operadora nessa finalidade e controladora para administração própria. Exige validação de finalidades e contratos. Preparar política de privacidade, termos, contrato de prestação, acordo de tratamento, política de retenção e resposta a incidentes.

## 6. Verificações pendentes [V/J]
Revisão de ameaça, testes de isolamento, MFA e recuperação, controles Cloudflare disponíveis no plano, revisão jurídica e análise de base legal/retensão. Segurança não deve ser considerada homologada sem evidências.


---
**Atualização v1.2:** consultar o documento `14_NFC_URL_Fixa_Retencao_Mensal.md`, que prevalece sobre referências anteriores a QR rotativo e histórico móvel de 30 dias. Permanecem vigentes DEC-001–DEC-044 nos demais aspectos; DEC-045 e DEC-046 detalham e substituem as regras de identificação física e retenção operacional.


## Atualização v1.2 — segurança de tags com URL imutável
A tag NFC contém somente link HTTPS público. Nunca gravar senhas, identificadores pessoais ou segredos de sessão na tag. Um link copiado permanece funcional enquanto a tag lógica estiver habilitada; redefinir sessão/epoch **não impede o uso da cópia**. Para ameaça grave, é possível suspender o identificador público, o que bloqueia original e cópias. Substituição física, se necessária, requer nova tag/URL distinta (exceção logística, sem alterar a URL de uma tag existente). Considerar compra de tags com proteção física e opção de bloqueio de escrita após programação; validar compatibilidade em aparelhos reais. Não depender da API Web NFC do navegador para abrir uma URL padrão [PR/V].
Auditoria de segurança conserva janela de 30 dias desde o evento. Para histórico mensal, excluir eventos subordinados aos chamados expurgados e avaliar consequências em relatórios/backup. A escolha de contagem por mês não se aplica aos logs de segurança.
