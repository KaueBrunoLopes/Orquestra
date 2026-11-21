# ORQUESTRA | Etapa 4.2-D — R03 (D1) / R04 (Rollback)

Data-base: 21/11/2026. Ambiente permitido: SOMENTE homologação.
Nenhuma mudança na branch `main`, nenhum restore/export real, nenhum novo banco,
nenhum upgrade de plano. Este documento não autoriza publicação comercial.

## R03 — Time Travel: consulta somente leitura

Após um deploy **já autorizado** pela trava
`ORQUESTRA_HOMOLOG_DEPLOY_ENABLED=true`, o workflow
`.github/workflows/deploy-homolog.yml` executa
`node scripts/homolog_d1_readonly42d.mjs`.

A sonda usa apenas:
1. `wrangler d1 info orquestra-homolog-db --config services/api/wrangler.homolog.toml --json`
2. `wrangler d1 time-travel info orquestra-homolog-db --config services/api/wrangler.homolog.toml --json`

Antes de executar, ela confirma exatamente o nome do Worker, o nome e ID
do D1 e o ambiente homologation. O segundo comando só é executado se o
primeiro confirmar exatamente a identidade do banco e a versão não for
`alpha`. Se o campo de versão vier ausente, `beta` ou desconhecido, a
sonda pode consultar **somente o comando de info** de Time Travel; o gate
só passa se a resposta trouxer um bookmark válido. Isso não pressupõe
compatibilidade do backend nem executa restauração.
Se o banco for `alpha` (legado), a sonda para e reporta
`LEGACY_D1_ALPHA`: Time Travel não está comprovado.

**Nunca executa** `restore`, `export`, `migrations apply`,
`d1 execute`, SQL, cópia de registros ou criação de recursos. Não publica
bookmarks, identificador do banco, token, cookies, senha, stderr ou conteúdo
da resposta. Não grava artefatos nem resultados em D1.

**Interpretação no Actions:**
- Somente a linha **`Resultado: PASS | motivo: METADATA_AND_BOOKMARK_AVAILABLE`**
  aprova a **consulta R03** (não prova restauração).
- `NÃO VERIFICADO` ou `PENDENTE`, permissões insuficientes, formato
  inesperado ou backend alpha mantêm R03 **pendente**.
- O step usa `continue-on-error` propositalmente porque roda após o deploy:
  um resultado inconclusivo não deve cancelar/reverter uma versão publicada.
  **O workflow geral verde, sozinho, não comprova R03.**
- Confirmar `D1 Time Travel` no painel Cloudflare conforme a política Free
  do banco (até 7 dias, se o serviço suportar); não confundir com janela
  garantida para restaurar um banco separado.

Cloudflare explica que Time Travel **sobrescreve o banco de origem** em um
restore; não é uma forma segura de criar cópia isolada. O teste remoto de
restauração permanece **NÃO EXECUTADO** e requer aprovação distinta,
ambiente separado e dados exclusivamente fictícios.

## R04 — Compatibilidade com versão anterior (somente local)

O script `scripts/rollback_compat42d.py` usa consultas SQL arquivadas
do Worker anterior à fase 4.2-D:
`cadfbcd42bd98c28d5536c67d05d726344edae37`.

Em SQLite descartável ele:
- Aplica as **13 migrações do repositório** e exige sequência contínua.
- Bloqueia alterações potencialmente destrutivas em migrações pós-iniciais:
  DROP TABLE/COLUMN/INDEX, ALTER RENAME, DELETE em massa.
- Cria 2 restaurantes sintéticos (cada um com mesa, NFC, ocupação,
  pedido de garçom e solicitação rápida).
- Clona o arquivo para outra base, sem alterar o original.
- Executa consultas históricas do dashboard, registros pendentes,
  NFC, versão da fila e lista de restaurantes no clone de schema atual.
- Simula concluir chamado e solicitação rápida em A, verificando que
  o restaurante B continua íntegro, não ocorre cruzamento entre tenants
  e não há violação de integridade SQLite/FK.
- Confere que a base de origem permanece inalterada.

**Resultado esperado:** `4.2-D R04 PASS local` no GitHub Actions.

**O que NÃO comprova:** deploy real de um Worker antigo, compatibilidade
de todos os endpoints, regressões em produção, reversão de migrations,
restauração remota D1, RPO/RTO ou disponibilidade durante um incidente.
Rollback real deverá usar PR isolado e aprovação explícita.

## Gates restantes

| Gate | Comprovação | Estado |
|---|---|---|
| R00 | Smoke anônimo 5 GET pós-deploy | Informado como verde pelo responsável |
| R01 | Sincronização/isolamento entre restaurantes | Relato de teste manual aprovado |
| R02 | Reconexão do frontend e outbox em simulação | 214 testes Node aprovados antes/pós PR #82 |
| R02 remoto | Reconexão usando dois operadores reais de homolog | Pendente |
| R03 consulta | Metadados D1 e Time Travel remotos | Pendente até ver resultado PASS no Actions |
| R03 restore | Restaurar base D1 isolada sem alterar homolog | Não executado; autorização separada |
| R04 SQL | Queries de Worker anterior contra schema atual em SQLite | A confirmar no CI deste PR |
| R04 remoto | Rollback de Worker real e retorno ao estado anterior | Não executado |
| R05–R07 | Cotas, segurança, LGPD e lançamento | Pendentes de aprovação |

### Referências

- `docs/ETAPA_4_2_D_HOMOLOG_REMOTE_READONLY.md`
- `docs/ETAPA_4_2_D_RESILIENCIA_GATES_LANCAMENTO.md`
- https://developers.cloudflare.com/d1/reference/time-travel/
- https://developers.cloudflare.com/d1/wrangler-commands/

## Evidência após PR #83 (21/11/2026)

O job remoto do deploy de homologação `44957695411` informou:

- **Smoke de acesso anônimo:** PASS, mas autorização do próprio Worker
  permanece inconclusiva quando há intervenção da Cloudflare Access.
- **R03 D1:** alvo confirmado, leitura da versão **não interpretada** pela
  primeira versão da sonda (`VERSION_UNCONFIRMED`); bookmark não consultado.
- Essa situação **não é falha de Time Travel**; prova inconclusiva corrigida
  na sonda do PR seguinte para testar o comando informativo sem inferir a versão.
- Nenhum `restore` foi executado.

Aguardamos a linha `Resultado: PASS` de uma nova execução remota antes de
aprovar R03. Uma execução com job verde mas `Resultado: PENDENTE`
**não é aprovação**.
