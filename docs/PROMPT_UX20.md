# Prompt técnico — UX20 | Abertura sincronizada da página pública

Você é o engenheiro responsável pelo Orquestra Restaurante, da TOORU. Implemente uma tela de carregamento única, elegante e responsiva para todas as entradas públicas NFC, QR e link direto (/t/:tag, /n, /q).

## Objetivo
Eliminar a percepção de carregamento fragmentado da página do cliente. Exibir o conteúdo inicial em uma única transição quando as informações, a autorização operacional e os recursos visuais críticos estiverem prontos. Não confundir fluidez percebida com redução comprovada de latência.

## Execução
- Verifique os SHAs reais de main e homologação e os PRs abertos. Parta da versão aprovada; mantenha SEC01 independente. UX20 substitui a estratégia de abertura progressiva da UX19, sem incorporar suas alterações não publicadas.
- Exiba um splash neutro assim que o bootstrap iniciar, antes dos chunks do cliente. Assim que os metadados públicos forem recebidos, exiba a logo real, o nome e a cor principal do estabelecimento. Se a logo não existir ou falhar, use a inicial/nome do restaurante; não invente logos.
- Use fundo claro, logo centralizada em espaço reservado, texto "Preparando sua experiência…", indicador discreto e animação suave. Respeite prefers-reduced-motion e acessibilidade.
- Monte a página real sob o splash, sem exposição visual, acesso pelo teclado, eventos de interação ou foco prematuro. Carregue em paralelo as imagens reais do DOM (logo, capa, destaque, campanhas), as fontes e as consultas permitidas. Aguarde decodificação da mídia, sessão válida ou estado final de erro/bloqueio, solicitações de garçom/conta, solicitações rápidas e verificação opcional de identificação quando habilitada.
- Não abra sessões em previews invisíveis. Não duplique POST de abertura, não altere autorizações, cookies, limites, idempotência, isolamento, estado de mesa, avaliação, regras de módulos ou LGPD. Não armazene dados operacionais ou pessoais no cache; preserve no-store.
- Não antecipe a abertura de cardápio, clube ou outras telas acessadas sob demanda. Não use progresso fictício nem atraso artificial desnecessário. Utilize uma janela visual mínima curta (450 ms), sem atraso adicional se as operações já demoraram mais.
- Limite a espera de mídia/fontes a 5 s após metadados. Mídia indisponível ou ainda pendente ao fim desse prazo deve usar fallback estável, sem aparecer tardiamente na abertura atual. Preserve a tentativa única de capa quando ela couber no prazo. Utilize fonte de sistema se o CDN continuar pendente. Nunca considere a sessão pronta por timeout.
- Aos 12 s de espera por operações essenciais em página visível, apresente mensagem de conexão e opção explícita de tentar novamente; preserve o bloqueio até resposta válida. Não reenvie automaticamente POST mutável. Em erro definitivo mantenha feedback e ações bloqueadas conforme o estado real.
- Revele o conteúdo inteiro em uma transição curta; não faça animações escalonadas dos blocos iniciais. Ative o foco e eventos de identificação somente quando revelado.
- Inclua testes com atraso controlado das APIs e imagens, ausência/erro/atraso de capa, navegação e estados reais, Chromium Android, WebKit iPhone, Firefox e desktop. Preserve os testes antigos de segurança e o orçamento de bytes; atualize expectativas estáticas que se tornaram incompatíveis, sem eliminar a cobertura.
- Registre decisões, arquivos, SHA, testes, limitações e procedimento de reversão. Não aplique migração nem altere secrets. Execute gates de CI, navegador e backup real do SHA exato. Homologue antes de solicitar aprovação de produção.

## Critérios de aceite
Não há renderização visual parcial durante a abertura; nenhuma ação pode ser acionada sob o splash; o conteúdo inicial aparece junto com mídias prontas ou fallback estável; falhas de rede nunca liberam indevidamente ações; a navegação e funções existentes continuam válidas. Medir tempo até a primeira pintura e revelação em aparelho físico antes de afirmar ganho de desempenho.
