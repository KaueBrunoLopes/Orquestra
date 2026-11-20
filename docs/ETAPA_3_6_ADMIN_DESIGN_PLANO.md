# ORQUESTRA — Etapa 3.6-A | Redesign criterioso do Admin

**Referência visual:** imagem de dashboard administrativo TOORU fornecida pelo proprietário em 20/11/2026. **Direção aprovada para iniciar:** estética SaaS premium com sidebar branca, vermelho-bordô como foco, topo claro, cartões com elevação discreta, ícones consistentes, boa hierarquia e responsividade.

**Política de execução:** uma entrega de cada vez; PR + CI + publicação somente em `chore/homolog-cloudflare` e **aceite visual do proprietário** antes de avançar. Nunca alterar `main`, produção, NFC, D1, sessões, MFA, fluxos de garçom/conta, prioridades, WebSocket ou domínio para trabalhar no design.

## Decomposição em cinco entregas

| ID | Entrega | Conteúdo visual/funcional | Portão de aceite |
|---|---|---|---|
| **3.6-A1** | **Shell: navegação + cabeçalho** | Sidebar com marca TOORU e subtítulo, item **Início** com destaque bordô, restaurantes reais e link operacional preservado; bloco institucional; cabeçalho branco com título/subtítulo e indicação verdadeira de MFA. Layout desktop/tablet/mobile. | Navegar do Início a restaurante e voltar, link do portal operacional abre nova aba, MFA/logout intactos, mobile sem corte/rotação, feedback visual aprovado. |
| **3.6-A2** | **KPIs e resumo inicial** | Cards executivos usando somente dados reais já disponíveis; identificar claramente métricas por período e escopo. Onde necessitar novo backend, avaliar uma API mínima em PR próprio antes de renderizar os valores. | Contagens reconciliadas com os registros reais e consultas limitadas por tenant/permissão; nenhuma métrica ilustrativa com aparência de dado real. |
| **3.6-A3** | **Listagem e filtros de restaurantes** | Tabela visual da referência, com nomes, status, quantidade de mesas *se dados disponíveis*, busca e filtros reais; ação de cadastrar; adequação mobile. | Filtros funcionam, paginação/limites respeitados, dados correspondem à API e botões conduzem a ações existentes. |
| **3.6-A4** | **Painel lateral e auditoria/status** | Módulos de status com *fontes comprováveis* e ações já presentes; organizar auditoria e operações de suporte reais. Não usar selos “LGPD conforme”, “WAF ativo” ou “100% operacional” sem verificação de verdade. | Cada status possui fonte conhecida e texto preciso; ações sem backend são omitidas, sem botões falsos. |
| **3.6-A5** | **Detalhes do restaurante, mesas e NFC** | Área selecionada com cabeçalho do restaurante, abas funcionais para marca, mesas/tags, acessos, configuração e auditoria pertinente, sem esconder ações atuais nem perder dados digitados. | Cadastro, edição, bloqueio/desbloqueio, substituição de tag, senha e MFA preservados; ID/URL NFC imutáveis, mobile e teclado aprovados. |

## 3.6-A1 — O que muda neste PR

- Modifica **somente o Portal do Administrador**: arquivo React do shell e CSS **escopado em `.admin-portal`**. Os componentes operacionais e a página NFC continuam com seus estilos atuais.
- Marca: reaproveitar `/tooru-mark.svg`, sem inventar logo extra; lettering TOORU e “SOLUÇÕES EMPRESARIAIS” são texto na interface.
- Sidebar branca de ~270 px no desktop, ativo em bordô, lista verdadeira de estabelecimentos; no mobile reorganiza o cabeçalho e mantém os estabelecimentos acessíveis em rolagem horizontal.
- Cabeçalho com “Painel Administrativo” e subtítulo “Gestão da Plataforma de Atendimento”. No lugar de sino e avatar logado falsos, usar avatar de **papel administrativo** e selo coerente `MFA ativo` somente na tela após autenticação.
- Respeitar o botão **Início**, os links e rotas existentes, a seleção de restaurante, a recuperação MFA e a sessão operacional independente.
- **Nenhuma busca, filtro, badge de chamado, notificação, plano, vencimento, cota, taxa de atendimento ou status de LGPD inventados.** Esses itens dependem de funcionalidades/dados e ficam sujeitos aos portões A2–A4.

## Critérios de qualidade

1. Responsivo em 320, 390, 768 e 1366 px; o menu de restaurantes deve permanecer utilizável.
2. Contraste adequado para labels e ações (meta WCAG AA), foco por teclado, nomes acessíveis e redução de movimento.
3. Nenhuma mudança nas chamadas de API; conferir que o Admin só aparece após MFA e que `/restaurante` abre em nova aba, sem compartilhar a autenticação.
4. Typecheck + testes Node/SQLite preexistentes + novo teste do shell + build Vite pelo GitHub Actions. Teste automatizado não substitui inspeção visual do navegador.
5. Aceite humano para avançar **somente depois de visualizar A1 na homologação**, sem juntar A2–A5 no mesmo PR.

**Observação:** a referência mostra QR Codes com vencimento e planos de assinatura; a versão do ORQUESTRA utiliza **tags NFC com URL permanente**, e planos/vencimentos/quota **não estão implementados**. A estética serve de referência; essas funções não devem ser apresentadas como existentes.
