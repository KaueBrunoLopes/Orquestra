# ORQUESTRA — Pacote 3.5 | Finalização operacional

**Ambiente:** `chore/homolog-cloudflare`. Nenhuma alteração em `main`, produção ou migrações D1.

## 3.5.1 — Navegação administrativa (#33, PR #34)

- Opção **Início** no menu lateral do Admin; retorna à listagem/cadastro (`selected=''`) sem efetuar logout e marca a opção ativa.
- Link **Portal do Restaurante** para o caminho relativo `/restaurante`, abrindo **nova aba**, sem transportar login, MFA ou cookies na URL. O painel operacional conserva autenticação independente.
- Itens acessíveis por teclado e visíveis também em telas menores; seleção dos restaurantes continua disponível no mobile.
- Testes automatizados: `services/api/test/pacote35_admin.test.ts`.

## 3.5.2 — Liberar todas as mesas (#32)

- Ação no **Portal do Restaurante**: **Liberar todas as mesas**; exige **1º OK** e **2º OK** com aviso de encerramento de chamados e invalidação de sessões NFC. **Cancelar qualquer confirmação não envia requisição ao servidor**.
- Ações autorizadas somente ao operador autenticado da unidade e protegidas por verificação explícita de confirmação no corpo e limite de frequência.
- **Uma transação D1** atualiza apenas ocupações abertas daquele restaurante, encerra seus chamados pendentes, gera eventos `CLOSED` por chamado, invalida somente sessões NFC dessas ocupações, gera **auditoria única** com contagem de mesas e avisa as telas por evento `sync.required`.
- Não altera tags NFC, identificadores públicos, status de mesas, credenciais, sessões operacionais, históricos atendidos ou outros restaurantes.
- Operação idempotente, inclusive caso duas requisições cheguem no mesmo milissegundo: marcador temporário exclusivo da transação evita duplicação de auditoria e eventos; o motivo estável é mantido após execução.
- Se não houver ocupações, a interface mostra aviso e não exige confirmações; a API também retorna `released:0` sem encerrar sessões.
- Testes automáticos: `services/api/test/pacote35_bulk_release_test.py` executa o SQL real em SQLite isolado (2 restaurantes, mesas com e sem ocupação, pendências, clientes NFC, histórico, auditoria, operação repetida), além de `services/api/test/pacote35_bulk_ui.test.ts` para dupla confirmação e autenticação de rota.

## Aceite manual essencial (sem repetição)

1. **Admin:** abrir um restaurante e voltar a **Início** pelo menu; abrir **Portal do Restaurante** em nova aba, sem deslogar o Admin. Verificar menus no mobile.
2. **Cancelar:** no restaurante com duas mesas ocupadas, cancelar o primeiro OK; repetir cancelando o segundo. Nenhuma mesa ou chamado deve mudar.
3. **Confirmar:** com duas mesas ocupadas e chamados pendentes, aprovar os dois OKs; ambas devem ficar livres e sem chamados, com aviso de quantidade. Um antigo navegador NFC não pode continuar pedindo atendimento naquela ocupação; o histórico e as URLs das tags permanecem.
4. **Isolamento:** outro restaurante e uma mesa já livre não podem ser alterados; repetir a operação não pode duplicar auditoria.

## Pendências do planejamento

- O fluxo de reativação sem F5 da issue #16 e os aceites de Pacote 3 continuam sujeitos a confirmação real no navegador (testes de CI não substituem E2E autenticado).
- Auditoria #27, proteção WAF/Access, backup/restore, teste real iOS/Android, domínio NFC definitivo e carga são gates da **Etapa 4 / piloto**, não alterações deste pacote.

**Política:** somente PRs para homologação com CI + deploy verdes; nunca promover `main` automaticamente.
