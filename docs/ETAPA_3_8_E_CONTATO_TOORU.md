# ORQUESTRA — Botão institucional “Fale conosco” no NFC (3.8-E)

**Decisão de produto:** o proprietário quer manter a identidade existente no rodapé da experiência NFC — logotipo TOORU e texto “Uma experiência, criada pela TOORU” — e acrescentar o botão discreto “Fale conosco” para possíveis restaurantes interessados na solução.

## Controle de configuração

- **Admin TOORU** (`/admin`) > **Início** > **Divulgação da plataforma** > **Fale conosco — TOORU**.
- Um único link global é usado em todos os restaurantes. **Não** é uma configuração por restaurante; ninguém autenticado apenas no Portal do Restaurante pode alterá-lo.
- O endereço é informado manualmente, sem link inicial e **desativado por padrão**. Pode ser editado ou desativado sem alterar dados operacionais.
- Exige HTTPS, host público, sem credenciais na URL, sem IP local e até 500 caracteres. Links como `https://toorusolucoes.com.br/contato` e `https://toorusolucoes.com.br/#contato` são apenas exemplos; não preencher automaticamente.
- Atualizações exigem MFA administrativo e número de versão (conflito `409 TOORU_CONTACT_CONFLICT`). As alterações são auditadas sem registrar o endereço na auditoria.

## Contratos e integração

- Migração **aditiva 0012** cria `tooru_contact_settings` com linha singleton `id=1`, versão, ativação e URL. Não altera tags, sessões, mesas, histórico ou nenhuma URL NFC permanente.
- API `GET /api/v1/admin/tooru-contact` retorna `{settings:{enabled,url},version}` após autenticação MFA.
- API `PUT /api/v1/admin/tooru-contact` recebe `{settings:{enabled,url},version}` e valida política de URLs e concorrência.
- A consulta pública `GET /api/v1/public/tags/{publicTagId}` passa a incluir somente `tooruContactUrl`: URL aprovada quando ativa ou `null` quando desativada. Uma `LEFT JOIN` singleton na consulta que já existe evita uma segunda solicitação HTTP ou abrir sessão.
- O botão abre o destino em **nova aba**, com `rel="noopener noreferrer"` e `referrerPolicy="no-referrer"`. A validação HTTPS é repetida no frontend antes da renderização.
- O rodapé permanece visível inclusive durante o agradecimento/convite Google; não há dependência de solicitar conta nem mudanças na fila de chamados.

## Testes

Automatizados: URL HTTPS, ausência de endereço inicial, validação cliente/servidor, versão concorrente, bloqueio sem MFA, singleton por plataforma, API pública sem exibir link desativado, integridade de tags e migração SQLite descartável.

**Aceite manual em homologação:**
1. Entrar em `/admin` com MFA e localizar **Fale conosco — TOORU** na página inicial.
2. Sem cadastrar link, conferir que o rodapé mantém logotipo e texto e **não exibe** botão.
3. Salvar endereço HTTPS válido, ativar a exibição; atualizar a página NFC e conferir botão discreto e funcional em Android/desktop.
4. Voltar ao Admin, desativar o botão e atualizar NFC. O botão deve desaparecer e o endereço permanecer no campo para reativação futura.
5. Alterar o link; a atualização não deve modificar URL NFC/tag, cardápio, pedidos, avaliação Google, tokens ou sessões.
6. Opcional: dois Admin simultâneos salvando versões antigas; o segundo deve receber conflito e recarregar antes de alterar.

**Gates:** somente `chore/homolog-cloudflare` até aceite; `main` e produção inalteradas. Cloudflare homolog recebe a migração 0012 **antes do Worker**. Nenhum restaurante real será usado para teste.
