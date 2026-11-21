# ORQUESTRA — Inspeção estrutural inicial e decisões de baixo risco

**Data:** 21/11/2026  
**Escopo:** leitura do código na branch `chore/homolog-cloudflare` sem alteração nos componentes operacionais.  
**Referência verificada:** `06fad0b7248946e9483505ed13d7c038e7e423ba`; o commit deve ser reconfirmado antes da execução.  
**Importante:** este documento é uma **pré-auditoria focalizada**, não substitui inventário completo, testes E2E, verificação em Cloudflare nem revisão externa de segurança.

## Comparação com auditoria histórica PR #26 (não reabrir achados corrigidos)

A auditoria `audit/pre-p3-security-performance-structure` é útil como histórico, mas sua base era anterior à expansão 3.8. Dois achados antigos foram **superados no código atual de homologação**:

- **Tamanho do corpo JSON:** o Worker usa `parseBoundedJson()` de `services/api/src/body.ts`, que percorre os chunks e interrompe a leitura acima de **8 KiB**, mesmo sem `Content-Length`. Isto corrige a característica apontada na auditoria antiga; testes adversariais de runtime continuam necessários.
- **Build reproduzível e auditoria de dependências:** há `package-lock.json` versão 3, e `.github/workflows/ci.yml` executa `npm ci`, `npm audit --omit=dev --audit-level=high`, typecheck, testes SQL/Node e build. A ausência de lockfile e de auditoria apontada na revisão antiga não corresponde mais à branch atual.

**Método obrigatório:** conferir cada achado antigo contra o SHA mais recente antes de propor correção. Uma falha histórica resolvida não autoriza reescrever o código correspondente.

## Candidatos e decisão provisória

| Arquivo | Caracteres / linhas | Observação | Diretriz |
|---|---:|---|---|
| `services/api/src/index.ts` | 92.453 / 1.098 | `route()` concentra endpoints públicos NFC, autenticação, restaurante, admin, streams, além de integridade e outbox | **Risco alto: não tocar sem caracterização HTTP/D1/WS e aprovação** |
| `apps/web/src/style.css` | 110.862 / 1.299 | Cascata histórica; grupos por Admin, Cliente NFC, Restaurante, 3.7 e 3.8 sobrepostos por ordem de importação | **Risco alto de regressão visual; exigir snapshot e comparação de CSS calculado** |
| `apps/web/src/restaurante/Restaurante.tsx` | 41.358 / 539 | Renderização, autenticação, mesas, sockets, configurações, sessões; alguns componentes visuais já estão isolados | **Possível primeiro pacote: extrair só componente visual independente** |
| `apps/web/src/admin/Admin.tsx` | 40.131 / 393 | Marca, mesas/tags, autenticação MFA, gestão de estabelecimentos, credenciais | **Risco moderado/alto: exigir testes de autorização e aceite de UI** |
| `apps/web/src/cliente/Cliente.tsx` | 20.178 / 304 | Acesso NFC, sessões e fechamento, garçom, conta, rápidos e ordem configurable | **Baixo retorno antes do lançamento; manter intacto por ora** |

Tamanhos são estimados a partir do texto UTF-8 retornado pelo GitHub em caracteres; não pressupõem correspondência exata com bytes de disco.

## Mapa de fronteiras a preservar

- `index.ts`: função `route()` aprox. linhas **145–1068**. Rotas públicas da tag entre 149–356; identidade/sessões e operação do restaurante 357–730; Admin 731 em diante. O arquivo contém tratamento de transações, autenticação e fechamento que **não devem ser alterados em refatoração apenas estética**.
- `style.css`: se dividido, preservar a sequência de importação original e a cascata. Blocos identificados incluem Admin (46+), NFC (444+), Restaurante (697+), Informações 3.8-A (1042+), Rápidos 3.8-B (1163+) e ordem dos botões (1260+). Alguns seletores atravessam páginas e precisam de inspeção.
- `Restaurante.tsx`: separar primeiro somente elementos de apresentação sem hooks nem efeitos e preservar `data`, `auth`, WebSocket, histórico, estado de modal e fluxos de senhas.
- `Admin.tsx`: qualquer extração que envolva senha, MFA, tags ou credenciais precisa de revisão específica; componentes de pré-visualização são candidatos futuros apenas com caracterização.
- `Cliente.tsx`: o import de validação/ordem NFC a partir do código TypeScript da API deverá ser documentado como contrato compartilhado. **Não migrar esse contrato durante a auditoria**; reavaliar em pacote próprio caso seja demonstrado benefício.

## Lacunas a fechar ANTES de mexer no runtime

1. Registrar os testes verdes do commit-base e verificar a versão efetivamente publicada na homologação.
2. Criar/confirmar cenários E2E com browser real para login, mesas, WAITER, BILL, QUICK, fechamento, múltiplos clientes, reconexão e Admin MFA; testes estruturais de código não demonstram comportamento completo.
3. Comprovar restauração de backup D1 em ambiente isolado e política para alterações de produção.
4. Configurar/verificar proteção de branches e checks obrigatórios no GitHub: o arquivo de workflow sozinho não impede um merge se não houver Rulesets.
5. Qualquer migração, alteração de infraestrutura, dependência, interface ou prioridade operacional deve ser separada do PR de refatoração e explicitamente autorizada.

## Ordem de execução segura, sujeita a novo aceite

1. **Concluir inventário somente leitura** do código e dos testes; não alterar branches existentes de auditoria.
2. **Revisar e ativar os guardrails** somente em janela segura, depois do aceite e de compreender o efeito do push na homologação. O PR #57 permanece draft, sem merge.
3. **Uma extração visual pequena** do painel do restaurante, somente se houver ganho claro e testes antes/depois. PR `refactor/*` com no máximo 12 arquivos e 900 linhas de diff.
4. Só depois avaliar separação de CSS ou de roteamento API; cada domínio em PR próprio e com validação específica.
5. **Priorizar lançamento**: se a refatoração estrutural não solucionar um risco concreto, postergar até após a publicação; não interromper as funcionalidades 3.8-C/3.8-D nem os gates P0 de produção.

## Regra de não interferência

A auditoria não autoriza merge, deploy ou alterações na `main`, em `chore/homolog-cloudflare`, no banco, no Worker ou no site TOORU. O relatório deve distinguir **observações confirmadas**, **hipóteses** e **gaps não testados**.

**Próxima evidência necessária:** teste ponta a ponta e comparação visual antes de aprovar qualquer extração.
