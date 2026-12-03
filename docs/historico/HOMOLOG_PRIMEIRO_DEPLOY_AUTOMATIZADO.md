# Primeiro acionamento da implantação automatizada — Orquestra

Data da solicitação: 20/11/2026.
Branch: `chore/homolog-cloudflare`.
Destino único autorizado: Worker `orquestra-homolog`, D1 `orquestra-homolog-db`.
Autorização: proprietária confirmou no chat que alterou `ORQUESTRA_HOMOLOG_DEPLOY_ENABLED` para `true`, após cadastrar segredos GitHub e verificar Cloudflare Access.

Este commit documental aciona o workflow `.github/workflows/deploy-homolog.yml`.
O próprio workflow deve validar a variável de autorização, executar testes e verificar os identificadores de destino antes de publicar.

## Checklist após a implantação
- [ ] Deploy Cloudflare concluído no GitHub Actions
- [ ] Painel identifica queda de rede sem F5 (teste 32)
- [ ] Painel restaura conexão e chamados sem F5 (teste 65)
- [ ] Página NFC reconhece reativação da tag sem atualizar (teste 46)
- [ ] Página NFC recebe alterações do link de cardápio sem F5 (teste 53)
- [ ] Sessão antiga exige novo escaneamento após liberação da mesa (teste 67)

**Atenção:** o merge na `main` ou publicação no site institucional da TOORU não fazem parte deste acionamento.
