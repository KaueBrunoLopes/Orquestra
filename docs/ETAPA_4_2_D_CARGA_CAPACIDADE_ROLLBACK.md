# ORQUESTRA — 4.2-D: capacidade, carga controlada e recuperação

**21/11/2026 · Ambiente exclusivo:** homologação. **Produção:** `main` sem alteração.
**Política:** Free-first, sem assinatura nova, backup externo, monitor externo ou mudanças em faturamento.

## 1. Indicadores de consumo solicitados

Em `/admin` > **Início > Verificações da plataforma > Consumo Cloudflare**, a plataforma apresenta:

| Métrica | Cobertura correta | Referência Free de planejamento |
|---|---|---:|
| Invocações HTTP de Workers | **Conta Cloudflare inteira**, não apenas um restaurante | 100.000/dia |
| D1 rows read | **Todos os bancos da conta**, não apenas ORQUESTRA | 5.000.000/dia |
| D1 rows written | **Todos os bancos da conta** | 100.000/dia |

A origem é o endpoint Cloudflare Analytics GraphQL **somente leitura**.
A consulta utiliza a janela do dia UTC, com atualização a cada 5 min e
enquanto o Admin estiver aberto/visível; atualização manual também é possível.
Verde até 70%; atenção a partir de 70%; preparar decisão a partir de 85%.
Acima de 100% a barra é limitada visualmente, mas o valor e percentual são preservados.

**Esses limites são referências documentadas, não comprovam plano ou cobrança.**
A Cloudflare pode ter atraso, amostragem, cotas por produto ou indisponibilidade.
Valores não aferidos aparecem como **Sem leitura**, nunca como zero/saudável.
Se o volume de linhas do dataset for truncado, essa métrica é desconhecida.

**Ainda não agregados no painel:** uso de Durable Objects, CPU, armazenamento D1,
plano efetivo, fatura e custos do GitHub. Conferir no dashboard do provedor.
Não se deve extrapolar a margem da conta com o consumo de um único Worker.

### Ativação segura da coleta (ação administrativa manual)

1. Verificar no dashboard a conta que contém `orquestra-homolog` e o banco de homologação.
2. Criar token Cloudflare com escopo **Account → Analytics:Read** e acesso mínimo
   àquela conta. **Não reutilizar** token de deploy com permissão de escrita.
3. No **Worker de homologação**, salvar `CF_ANALYTICS_READ_TOKEN` como *Secret*
   e `CF_ANALYTICS_ACCOUNT_ID` como configuração/segredo de ambiente do Worker.
   Não incluir os valores no GitHub, código, prints, navegador ou variáveis públicas.
4. Validar com um Admin que completou MFA: ausência de credencial => “Leitura não
   configurada”; consulta válida => valores/porcentagens; erro de autorização =>
   “Sem leitura”. Conferir os mesmos totais e janelas no dashboard Cloudflare.
5. Validar que usuário público, NFC e operador não alcançam
   `GET /api/v1/admin/capacity-usage`. O caminho é protegido por `adminAuth` e MFA.
6. Se o token for revogado, o painel volta a “Sem leitura”; o atendimento não sofre
   alteração. Nenhuma credencial nem métrica de clientes são persistidas no D1.

**Não habilitamos credenciais em contas externas nesta etapa.** A telemetria só
funcionará após a configuração explícita e a verificação em runtime.

### Diagnóstico do provedor (revisão após 4.2-D)

O Admin anteriormente retornava apenas "Cloudflare não confirmou os dados", pois
Workers e D1 usavam uma única requisição GraphQL e todos os erros eram
normalizados como "unavailable". Uma falha em um dataset podia ocultar a
medição do outro. Essa ausência **não** prova que o token está incorreto.

Agora os datasets são consultados **separadamente**, apenas com `Analytics:Read`:
- leitura confirmada de um dataset preservada mesmo se o outro falhar;
- diagnóstico seguro por grupo de indicadores, sem resposta ou mensagens brutas;
- motivos: credencial ausente, Account ID malformado, autenticação, permissão,
  limite de consulta, formato inválido, conta não acessível, erro de provedor,
  tempo esgotado, falha de rede, resposta incompleta e resultado truncado;
- timeout individual de oito segundos (somente Admin aberto/visível,
  atualização a cada cinco minutos);
- nenhum erro expõe token, Account ID, tags NFC ou identificações de cliente.

Se aparecer **permissão**, confirmar o escopo `Account → Account Analytics → Read`
e restrição de conta no token. Se aparecer **conta não acessível**, conferir
`CF_ANALYTICS_ACCOUNT_ID` (**Account ID**, não Zone ID) e a conta vinculada ao
token. Se aparecer **formato da consulta**, o problema está na integração,
não exige gerar novo token. Mensagens de erro são categorizadas no servidor,
nunca devolvidas diretamente.

**Validação real ainda pendente:** após a publicação da branch de homologação,
conferir leitura no Admin e valores correspondentes no dashboard Cloudflare.
Não alterar secrets, deploy de produção ou planos pagos automaticamente.

### Revisão 4.2-D — casos do painel após o token configurado

Uma captura da homologação mostrou **Workers: erro genérico do provedor**
e **D1: problema de permissão**, ambos sem leitura válida.

A coleta do Worker foi ajustada para **até 1.000 linhas por consulta**,
conservando o erro `truncated` quando atinge esse limite: não exibir soma
incompleta como consumo total. Isso reduz a carga do GraphQL, mas não
garante sozinho que todos os dados estejam acessíveis.

Categorias agora distinguidas segundo
https://developers.cloudflare.com/analytics/graphql-api/errors/:
- `permission`: confirmar `Account → Account Analytics → Read` **e o recurso
  de conta correto** no token; a verificação ocorre no painel Cloudflare.
- `graphql-error`: erro GraphQL não classificado; o token pode estar correto,
  e o problema pode exigir revisar o conjunto de dados/consulta.
- `invalid-query`: revisar campo/tipo/assinatura da consulta.
- `dataset-limit` / `rate-limit`: reduzir custo/intervalo ou conferir orçamento
  de API; **não** significa que é necessário comprar um plano.
- `provider-unavailable`: status HTTP 5xx ou indisponibilidade identificada.
- `truncated`: resposta possivelmente incompleta; porcentagem não é calculada.

As mensagens originais da Cloudflare, valores de tokens, headers e Account ID
**não** são enviados ao frontend nem registrados. Diagnósticos são agrupados
e o acesso continua sob MFA. Nenhuma credencial é alterada no GitHub.

Após confirmar o deploy em homologação: conferir nome exato da permissão,
o recurso de conta do token, Account ID no Worker e atualizar o painel.
A coleta só será considerada validada após mostrar métricas reais e
conferi-las no dashboard Cloudflare.

## 2. Carga local controlada (CI e pré-deploy)

`python scripts/controlled_load42d.py`:

- Usa **todas as migrations** e banco SQLite temporário com WAL.
- Cria 8 restaurantes fictícios, 6 mesas cada e 576 atendimentos simulados.
- Executa 8 operadores SQL concorrentes usando as consultas de mapa e fila
  extraídas do Worker real, sob escopo de cada restaurante.
- Verifica unicidade de chamados pendentes, ausência de consulta cruzada, integridade
  de FKs, preservação de tags e encerramento dos atendimentos.
- Simula perda/reabertura de conexão; injeta falha após inserção para comprovar
  que a transação é revertida sem deixar atendimento parcial.
- Registra p50, p95, transações/s **do SQLite local**; não estabelece SLO remoto.

**Bloqueios:** não há URL de destino, CLI de deploy, token Cloudflare, requisição
HTTP externa, carga WebSocket nem operação em dados reais. O script roda em CI
descartável. O CI e o pré-deploy mantêm os gates de segurança anteriores.

## 3. Recuperação e rollback (procedimento, NÃO executado)

**Incidente de severidade P0**: falha em autorização entre restaurantes,
perda/inconsistência de dados, indisponibilidade repetida de D1 ou mudança
que permita acesso público ao painel. **P1**: filas atrasadas, Cron falho,
lentidão sem perda de integridade.

1. **Congelar mudanças**: suspender novos merges e deploys, identificar versão
   `chore/homolog-cloudflare` e run de Actions. Preservar evidências mínimas
   sem exportar PII, cookies, tokens, ou URLs permanentes NFC.
2. **Distinguir código e dados**: uma reversão do Worker **não desfaz migrações** D1.
   Inspecionar migrations e compatibilidade da versão anterior antes de um redeploy.
3. **Rollback somente de código, homologação**: escolher último commit com CI
   aprovado, revisar diffs, abrir PR de revert na branch de homologação,
   testar e publicar sob os gates existentes. Não forçar `main` nem substituir
   secrets ou IDs. A decisão e o commit alvo devem ser registrados.
4. **Se o banco estiver afetado:** não executar restore in-place sem autorização
   expressa, janela de manutenção e plano de perda de dados. Verificar bookmark
   Time Travel e limites. Ensaiar a recuperação **em banco isolado com dados
   fictícios** antes de qualquer mudança no banco ativo.
5. **Reabertura**: confirmar autenticação/MFA, separação de tenants, atendimento
   com duas sessões, fila/outbox, reconexão WS e Cron, tags permanentes e
   integridade; observar por janela de estabilização definida.
6. **Registro de incidente**: início/fim, impacto, causa, ação, autorizações,
   métricas e evidências sem PII. Revisar runbook e regressões.

A etapa atual **não** implementa rollback ou restauração automática. Isso seria
arriscado com D1 e exige aprovação específica.

## 4. Gates ainda pendentes para considerar 4.2-D concluída no runtime

- [x] Código de indicadores e estados desconhecidos; consulta Analytics sob MFA.
- [x] Testes de consumo/thresholds e carga sintética em CI/pré-deploy.
- [x] Plano de falhas, reconexão, rollback e limites documentados.
- [ ] CI verde no PR e na branch integrada.
- [ ] Revisar Cloudflare Account ID e ativar token Analytics:Read do Worker de homologação.
- [ ] Validar indicadores reais no Admin frente ao dashboard Cloudflare.
- [ ] Medir carga HTTP real, D1, WS e reconexão em homologação com tráfego
      pequeno e autorizado, limite de requisições, janela e critério de parada.
- [ ] Exercitar rollback de Worker sem perda de dados e recuperação D1 em
      **banco separado descartável**, mediante autorização.
- [ ] Comprovar p95, taxas de erro, uso de CPU, DO, Cron/outbox e RPO/RTO remoto.
- [ ] Fechar pendências 4.1-B, Cloudflare Access/WAF/secrets, LGPD jurídica.

**Conclusão:** execução local preparada, não lançamento aprovado. A primeira
implantação comercial ocorrerá diretamente em produção **depois** dos gates P0,
sem piloto real, conforme decisão do proprietário.

## Fontes técnicas

- https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/
- https://developers.cloudflare.com/d1/observability/metrics-analytics/
- https://developers.cloudflare.com/analytics/graphql-api/getting-started/authentication/
- https://developers.cloudflare.com/d1/reference/time-travel/
- docs/ETAPA_4_2_B_FREE_FIRST_UPGRADE.md
- docs/ETAPA_4_2_C_ALERTAS_FREE.md
