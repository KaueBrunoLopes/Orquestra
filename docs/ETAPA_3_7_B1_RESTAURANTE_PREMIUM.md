# ORQUESTRA — Etapa 3.7-B1: redesign do painel do restaurante

**Rota:** `/restaurante` | **Repositório:** `KaueBrunoLopes/Orquestra` | **Destino de integração:** `chore/homolog-cloudflare`

## Direção visual aprovada
Referência enviada pelo responsável com cartões de mesas e lista de chamados. A implementação deliberadamente difere da imagem: **menu lateral retrátil**, **mesas na coluna principal esquerda** e **fila vertical de chamados na direita**.

A marca segue o logo, a cor principal e a cor de apoio já cadastrados no Administrador e usados pela tela NFC. Utiliza `glassmorphism`, camadas translúcidas, blur progressivo e sombras espaciais. A experiência de mobile usa menu sobreposto controlado; no desktop, o menu recolhe para uma faixa de ícones. Animações respeitam `prefers-reduced-motion`.

## Operação
- Indicadores reais: cadastradas, livres, ocupadas, chamados pendentes.
- Mesa clicável (botão nativo): abre modal acessível com situação da ocupação e **chamados pendentes somente daquela mesa**, com botão `Atender chamado`. Quando não há chamado, mostra estado da mesa e opção de liberação manual apenas quando ocupada.
- Fila vertical mantém ordem já entregue pela API (contas prioritárias, depois garçons) e permite atendimento direto usando o mesmo `complete(id)`.
- **Ao atender uma conta, preserva-se a confirmação atual que libera a mesa e encerra outras pendências**, sem contornar o procedimento.
- WebSocket, alertas sonoros sob ativação do navegador, histórico, exportação CSV, preferências, troca de senha, dispositivos conectados, sessão, expiração, revalidação de snapshot e liberação de todas as mesas permanecem operacionais.
- Ação de liberar todas as mesas continua exigindo duas confirmações e usando o endpoint existente.
- Estados de carregamento inicial e de dashboard autenticado sem dados exibem skeleton (não mostram indicadores inventados); os estados sem chamados exibem mensagem de ausência de solicitações.
- Foco inicial no modal, contenção básica de Tab, Escape e retorno do foco ao card na saída.

## Extensão de leitura (sem migração)
O endpoint autenticado `GET /api/v1/restaurant/dashboard` agora inclui `logoUrl`, `primaryColor` e `accentColor` derivados da **mesma linha de `restaurants` já vinculada à sessão autenticada** por `restaurantAuth`. Não cria novos endpoints, não altera consultas de solicitações, não faz gravações, não adiciona permissões e não expõe marca de outro tenant.

As novas propriedades são opcionais no tipo frontend para manter compatibilidade com snapshots anteriores/fixtures de testes.

## Critérios de aceite visual
1. Abrir `/restaurante` em homologação com estabelecimento de logo configurado; confirmar marca e mesma paleta NFC. Testar menu expandir/recolher.
2. Conferir mesa livre, ocupada, chamada de garçom, conta pendente e bloqueada. Clicar em uma mesa com chamado: verificar modal, tipo correto, espera e botão `Atender chamado`.
3. Em mesa descartável de homologação, chamar garçom da NFC, validar entrada via WebSocket na fila direita e no card, concluir no card e conferir atualização.
4. Pedir conta, confirmar que o botão preserva aviso de liberação; cancelar e garantir que não envia operação. Depois validar conclusão intencional.
5. Conferir viewport de desktop, tablet e mobile; skeleton, alertas, conexão, histórico, dispositivos e som.

**Não alterar `main`, produção, `TOORU_LP`, tags NFC, modelo D1, regras de chamadas, autenticação ou retenção.** Sem aprovação visual não iniciar B2.
