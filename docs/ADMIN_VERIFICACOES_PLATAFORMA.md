# ORQUESTRA — Diagnóstico administrativo (pós-Etapa 3.6)

**Escopo:** exclusivo do Administrador TOORU em `/admin`, somente em homologação. Não implica aprovação de produção, proteção WAF, disponibilidade do Durable Object/WebSocket ou certificação LGPD.

## Solicitação atendida

- Botão duplicado “Cadastrar restaurante” retirado da tabela; formulário continua ao lado da lista e com envio original.
- Indicadores executivos **Visão geral** permanecem **somente no Início** do Admin, e não nos detalhes de cada restaurante.
- Novo cartão **Verificações da plataforma** à direita da auditoria recente, acima da Central de suporte.

## Dados efetivamente verificados

Rota de leitura `GET /api/v1/admin/system-status`, protegida pelo `adminAuth(req,db)` com MFA:

1. **Status da plataforma:** resposta autenticada do Worker e `SELECT 1` no D1. “Respondendo” significa somente que essa consulta foi bem-sucedida; **não prova uptime contínuo, WebSocket, DO, NFC ou experiência do usuário**.
2. **Vínculos entre restaurantes:** consulta D1 para detectar mesas sem restaurante, tags associadas a mesa de outro restaurante, ocupações associadas a mesa incompatível ou chamados associados a ocupação de outro restaurante. “Sem desvios” é somente **integridade referencial observada**, não garantia de isolamento de autorização entre contas.
3. **Acesso administrativo:** a rota só executa após autenticação MFA válida naquela sessão, não equivale a teste adversarial de todos os fluxos.
4. **Conformidade LGPD:** **Não avaliada**. Exige revisão jurídica/organizacional e evidências adicionais; nunca exibir “conforme” a partir de testes técnicos.

Resposta expõe apenas estados e horário `checkedAt`; sem nomes, tags, histórico, segredos ou dados pessoais. Em falhas, estado “Não verificado”/“Atenção”, **nunca aprovação por padrão**.

## Periodicidade e custos

O cartão consulta ao montar no **Início** e a cada **5 minutos** enquanto o navegador está visível, além de atualização manual. Ao sair da Home, o componente é desmontado e o intervalo é cancelado; voltar ao navegador reexecuta. A consulta faz leituras no D1 e **não é monitoramento 24h nem alarme externo**. Se forem necessários alertas contínuos no futuro, criar pacote separado com infraestrutura, métricas, custos, alarmes e provas de falha.

## Validação mínima

1. No Início, verificar os quatro indicadores diagnósticos, horário, botão Atualizar e descrição de escopo; não confundir LGPD com avaliação positiva.
2. Entrar em restaurante: **Visão geral** e cartão de diagnósticos não aparecem; cinco abas A5 continuam funcionando.
3. No Início, confirmar que a tabela não contém botão duplicado de cadastro e que o formulário ao lado continua funcional. No mobile, as colunas são empilhadas.
4. CI Node, SQLite real, typecheck e build; PR único, merge e deploy **somente** em `chore/homolog-cloudflare`. Nunca `main`, produção ou site `TOORU_LP`.
