# Sprint 02 — Integração operacional e recuperação de MFA

**Escopo nesta branch**: cliente NFC com sessão vinculada à tag, recuperação MFA usando códigos de uso único, rotação protegida por TOTP, testes de integridade SQL e melhorias de diagnóstico.

## Fluxo MFA

- Na criação do primeiro administrador, o script produz 10 códigos ORQ-XXXXXX-XXXXXX-XXXXXX-XXXXXX de uso único, derivados de 96 bits aleatórios. O D1 armazena somente SHA-256 dos códigos normalizados.
- O operador guarda os códigos offline; somente o valor digitado na etapa MFA é comparado ao hash armazenado.
- O consumo é atômico e associado à sessão administrativa. Tentativas repetidas não devem autenticar outra sessão.
- A rotação requer sessão MFA válida e código TOTP **novo**, substitui todos os códigos anteriores e apresenta os novos uma única vez.
- Rodar a migração 0003 após 0001 e 0002 **antes** de usar a funcionalidade.
- O código na tag NFC permanece imutável. Para evitar confusão entre abas, toda consulta/criação de chamado exige o identificador da tag na rota e o backend confere que corresponde à mesa da sessão.

## Validação local

```bash
npm install --no-audit
npm run typecheck
npm test
python services/api/test/schema_test.py
python services/api/test/queries_test.py
python services/api/test/sprint02_integration_test.py
npm run build -w apps/web
```

## Próxima etapa

A homologação com Cloudflare, provas de concorrência por requisições HTTP, fluxo Playwright e testes de NFC real continuam pendentes. Nenhum deploy de produção nesta branch.

**Status**: os testes SQLite validam invariantes, mas não demonstram concorrência HTTP ou WebSocket sob carga real. A configuração Cloudflare e publicação foram explicitamente adiadas.
