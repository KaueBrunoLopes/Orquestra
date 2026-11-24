# Vértice — Marco de recuperação antes da expansão

**Marco lógico:** 24/11/2026, após aprovação das decisões de produto e antes da primeira migração/feature nova.  
**Escopo:** preservar versão anterior que já funcionava (NFC, chamados, salão, segurança, LGPD) e a especificação aprovada.  
**Alvo operacional:** SOMENTE homologação; produção/`main` jamais por inferência.

## 1. Identificadores congelados

| Parte | Ref / dado verificável | Estado |
| --- | --- | --- |
| Código do produto **antes** das features | **SHA imutável** `fc07f94b53234aa65406d5552fb7f45370431aed` | **CONGELADO** |
| Branch localizadora do código | `snapshot/vertice-pre-expansao-2026-11-24` | Criada no GitHub apontando para o SHA acima |
| Branch de documentação de requisitos | `docs/vertice-operacao-integrada-requisitos` / PR #101 | Documento-mestre e especificação; o **commit exato** ficará imutavelmente referenciado por commit SHA na versão de aceite, além da branch localizadora de snapshot |
| Base homolog antes de expansão | `chore/homolog-cloudflare` no SHA acima | Nenhuma feature nova nesse ponto |
| Base produção | `main` SHA `18ff4f05b5b28ea14ccecc4ffbfeb71f158d86f6` | Não alterada; não equivale a deploy comercial |
| Banco D1 homolog | `orquestra-homolog-db` | **SEM snapshot independente confirmado até este momento** |
| Recursos Workers/DO, secrets, Access e WAF | Configuração externa na Cloudflare | **SEM inventário versionado/restaurável exato** |

**Importante:** branches podem ser movidas e apagadas. O **SHA dos commits** é a identificação canônica do código. Preservar a branch de snapshot e o repositório privado; idealmente exportar um `git bundle`/cópia segura para armazenamento fora do GitHub. Não apagar o repo/refs de recuperação.

## 2. Retorno ao código congelado — procedimento controlado

O responsável técnico deve executar **apenas depois de identificar o estado atual e de autorizar rollback**, em **nova branch**, jamais via `git reset --hard` na `main` ou por force-push:

```bash
git fetch origin
git switch --detach fc07f94b53234aa65406d5552fb7f45370431aed
# Versão original conferível; não modifica Cloudflare ou D1:
git rev-parse HEAD
git diff --stat fc07f94b53234aa65406d5552fb7f45370431aed
# Se necessário preparar PR de rollback controlado:
git switch -c recovery/vertice-pre-expansao-YYYYMMDD
```

**Nunca apenas implantar Worker antigo em cima de banco migrado** sem prova de compatibilidade. Um rollback de código não apaga migrations D1 nem reverte cadastros, sessões, entitlements ou dados de pedidos. Antes de utilizar o Worker anterior: conferir migrações pós-marco, compatibilidade do schema, versão de segredos e riscos de perda dos pedidos feitos desde o marco.

**Se for apenas desligar features novas:** primeiro usar os entitlements **default OFF** e o modo legado preservado, sem fechar sessões existentes. Essa reversão funcional deve ser testada, mas não substitui restauração de banco quando houve corrupção de dados.

## 3. Banco, segredos e infraestrutura — o limite do que pode ser restaurado exatamente

A Cloudflare mantém Time Travel D1 por **até 7 dias no plano Workers Free** e **30 no Paid**. Trata-se de uma janela móvel, não de um snapshot permanente. A data/hora do marco sozinha não garante restauração após o vencimento. D1 `time-travel restore` sobrescreve a base ativa: **PROIBIDO usá-lo como teste em homologação ativa ou produção sem autorização expressa.**

**Para um ponto de restauração exato e durável**, exige-se, antes de aplicar a primeira migration remota nova:
1. Exportação **somente do D1 de homologação**, com acesso administrativo autorizado, destinada a um artefato **criptografado**, mantendo compatibilidade transacional. Nunca publicar SQL, dados de clientes, PINs ou export bruto em logs, GitHub ou conversa.
2. Armazenamento privado independente do Worker/DB (cofre ou bucket cifrado com acesso e retenção controlados), com hash/checksum, data UTC, ID do banco e versão do schema. Recuperação da chave de cifragem sob custódia da TOORU, não no mesmo local da cópia.
3. Inventário **sem valores em claro** de nomes/versões dos secrets, rotas Workers, bindings D1/DO, Access/WAF e dispositivos/integrações. Segredos em um gerenciador externo; não copiar em arquivo do GitHub.
4. **Restauração ensaiada em ambiente isolado** e validação de dados mínimos; anotar quem executou e o resultado.
5. Fazer o snapshot **logo antes de qualquer alteração remota** de banco, para não restabelecer dados antigos por acidente. Uma exportação de hoje não contempla pedidos criados depois: rollback exige decisão de reconciliação de lançamentos posteriores.

**Fontes oficiais:** 
- https://developers.cloudflare.com/d1/reference/time-travel/
- https://developers.cloudflare.com/d1/best-practices/import-export-data/
- https://developers.cloudflare.com/workflows/examples/backup-d1/

## 4. Critérios bloqueantes para integração e deploy dos novos módulos

- [x] Código anterior ao desenvolvimento localizado por SHA imutável.
- [x] Branch de snapshot do código criada.
- [x] Documento-mestre e decisões completas formalizados em PR separado.
- [ ] Backup remoto **criptografado e externo** do D1 verificado, com restauração isolada.
- [ ] Inventário de configuração externa e política de custódia de secrets/credenciais.
- [ ] Smoke de regressão e compatibilidade de migrações em teste local (repetir a cada entrega).
- [ ] Confirmação do responsável técnico para migrar D1 de homologação.
- [ ] Liberação explícita do proprietário para qualquer ação em `main`/produção.

**Estado de recuperação total:** **PARCIAL** — código congelado e documentos versionados; recuperação exata e duradoura de dados/infra **AINDA NÃO COMPROVADA**. Não marcar como completa até exportação/restore isolado e inventário.

## 5. Política durante o desenvolvimento

Implementar e testar P0/P1 em **branch feature isolada** e PR de homologação, sem merge/deploy que possa aplicar nova migration remota até completar os bloqueios acima. Só notificar o proprietário quando for indispensável configurar cofre de backup, chave sob custódia, recurso Cloudflare ou aprovar despesa. Não movimentar a `main`, não comprar plano automaticamente, não publicar novos recursos ao público e nunca mascarar lacuna de backup.
