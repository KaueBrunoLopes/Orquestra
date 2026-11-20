# ORQUESTRA — CR-03 | Backup e recuperacao sem risco para bancos existentes

**Estado:** prova local automatizada em branch de teste; recuperacao real Cloudflare D1 **nao executada**.
**Base:** `chore/homolog-cloudflare`; `main`, producao e `orquestra-homolog-db` fora de escopo.
**Regra do proprietario:** somente tres testes essenciais na Etapa 2, sem repeticoes manuais.

## 1. O que o teste automatizado comprova

Execute `python services/api/test/backup_recovery_test.py` (incorporar ao CI antes de merge).

- Cria exclusivamente dois arquivos SQLite descartaveis e ficticios em diretorio temporario.
- Aplica **todas as migracoes reais** de `database/migrations`.
- Cria dois restaurantes ficticios, tags, ocupacoes, sessoes, chamados e eventos.
- Exporta snapshot SQL da origem e importa em **outra base**, valida contagens, integridade e FKs.
- Usa SQL de expurgo **extraido do Worker** (`index.ts`) para remover da copia registros de outubro ja encerrados, preservando chamados `PENDING` e os do mes atual. Confere exclusao em cascata de participantes e eventos.
- Confere auditoria com retencao de 30 dias separada.
- Simula uma **politica de contencao pos-restauro** no destino: revogar sessoes autenticadas/anonimas e incrementar epocas das mesas, mantendo IDs publicos das tags. A simulacao nao implementa nem executa essa operacao remotamente.
- Verifica que a origem nao sofreu mutacoes.

**Nao comprova:** exportacao D1 real; importacao D1 remota; consistencia de snapshot sob trafego; funcionamento do Worker ou WebSocket depois da recuperacao; janela Time Travel, RTO, RPO, retencao externa ou automatizacao de backups. Esses pontos continuam pendentes.

## 2. Seguranca absoluta — o que NAO executar

**PROIBIDO executar qualquer restauracao Time Travel sobre `orquestra-homolog-db` ou sobre um banco de producao.** `wrangler d1 time-travel restore` sobrescreve o banco **no lugar**, e Time Travel nao cria um clone em outro banco.

**Nao** executar `d1 migrations apply --remote`, `d1 execute --remote --file`, `DROP`, `DELETE` ou `UPDATE` contra o banco atual como parte deste ensaio.

Nunca subir SQL de backup, cookies, chaves, tokens, emails reais ou capturas com dados para GitHub, PR, chat ou logs. Backup com dados reais exige armazenamento criptografado, acesso limitado, periodo de retencao e revisao LGPD.

## 3. Ensaio real no D1 — roteiro manual FUTURO, com aprovacao especifica

Fazer somente quando existir acesso autorizado a Cloudflare e uma janela de testes. O roteiro abaixo **nao e acionado por CI**.

1. Confirmar a conta e o tipo de D1 por `wrangler d1 info`; verificar suporte a Time Travel e plano. Registrar **somente informacoes nao sensiveis** (versao, janela).
2. Provisionar uma base **de origem descartavel CR03** com dados ficticios e identificador exclusivo (nao usar `orquestra-homolog-db`). Criar uma **segunda base de destino CR03**, com outro UUID. Confirmar os dois nomes/IDs e isolamento antes de qualquer escrita.
3. Com armazenamento privado preparado e nenhuma informacao real, exportar **apenas a base descartavel de origem** para SQL via `wrangler d1 export <ORIGEM_FICTICIA_CR03> --remote --output=<CAMINHO_PRIVADO>/cr03.sql`.
4. Importar **apenas no banco descartavel de destino** via `wrangler d1 execute <DESTINO_FICTICIO_CR03> --remote --file=<CAMINHO_PRIVADO>/cr03.sql`. Conferir compatibilidade do formato exportado, ordem de chaves e recursos suportados pelo D1. Nunca repetir contra o banco existente.
5. Verificar no destino a contagem de registros por tabela, integridade referencial, tags imutaveis, isolamento entre restaurantes e leitura de historico/CSV. Verificar `PENDING`, expurgo mensal e auditoria em fuso local.
6. Definir e **aprovar explicitamente** uma rotina real de contencao de sessoes apos desastre (o teste local nao garante que logins ou cookies revogados depois do snapshot continuem revogados). Nao servir trafego restaurado antes dessa reconciliacao.
7. Medir tempo de exportacao/importacao/validacao, registrar checkpoint, erros e tempo de recuperacao. Registrar RPO/RTO **medidos**, nao apenas metas.
8. Eliminar arquivos descartaveis em armazenamento privado, conforme politica de retencao; qualquer exclusao de banco remoto precisa de autorizacao propria. Nao deixar copias SQL acessiveis publicamente.

**Time Travel:** disponivel automaticamente em D1 sobre subsistema `production`; janela documentada de 7 dias no Workers Free e 30 dias no Paid. O suporte da conta real **nao foi confirmado**. As bookmarks nao substituem uma politica de copia externa. Para retencao alem da janela, considerar exportacao protegida para R2 ou outro destino, com testes de restauracao e gestao de credenciais.

## 4. Criterio de aceite do CR-03

| Verificacao | Evidencia minima | Estado inicial |
|---|---|---|
| Ensaio SQLite isolado | CI verde e logs resumidos sem dados sensiveis | Em execucao nesta branch |
| D1 de origem e destino descartaveis | Nomes/IDs distintos e comprovacao de destino | NAO EXECUTADO |
| Exportar e importar D1 real ficticio | Log de operacao, contagens e integridade apos importacao | NAO EXECUTADO |
| Revogacao e expurgo pos-restauro | Evidencia no destino de sessoes e retencao, sem ressuscitar acessos | NAO EXECUTADO |
| RPO/RTO e backup protegido | Metricas, retencao e acesso documentados | NAO EXECUTADO |

**Gate:** CR-03 so fica aprovado para piloto quando houver prova D1 real e aprovacao humana. CI local sozinho muda o status para **PARCIAL**, nao para **PASSOU D1**.

## 5. Referencias externas verificadas em 20/11/2026
- https://developers.cloudflare.com/d1/reference/time-travel/
- https://developers.cloudflare.com/d1/best-practices/import-export-data/
- https://developers.cloudflare.com/workers/wrangler/commands/d1/

**Fora do escopo deste PR:** alteracoes de `main`, Worker, banco de homologacao, DNS, `TOORU_LP`, producao, secrets, novo servico de backup remoto e merge automatico.
