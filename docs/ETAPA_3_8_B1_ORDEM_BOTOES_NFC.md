# ORQUESTRA — Ajuste 3.8-B1: ordem configurável dos botões NFC

## Decisão
O restaurante autenticado pode definir em **Configurações → Ordem dos botões NFC** a ordem de
**Ver Cardápio, Chamar Garçom, Pedir a Conta e Solicitações rápidas**. Setas visíveis
permitem reordenar no mobile e no desktop sem exigir drag-and-drop. Há opção de
restaurar a ordem original e salvar.

## Persistência
- Migração aditiva `0010_restaurant_nfc_button_order.sql`, tabela isolada por
  `restaurant_id`, JSON array de 4 códigos e edição otimista por `version`.
- `GET/PUT /api/v1/restaurant/nfc-button-order`, com cookie operacional
  autenticado, Origin no PUT, limite por sessão, verificação da versão e auditoria
  somente dos códigos de botões, sem dados do visitante.
- `GET /api/v1/public/tags/{publicTagId}` publica exclusivamente a ordem validada
  do mesmo restaurante, com fallback `MENU → WAITER → BILL → QUICK`.
- A tela NFC renderiza os cartões na **ordem real do DOM**, preservando a navegação
  por teclado e leitores de tela. Cartões opcionais (MENU e QUICK) são omitidos
  quando não disponíveis, sem ocupar espaço. O link de Informações e redes sociais
  continua secundário.

## Invariantes
- A ordenação é **somente visual**, não altera prioridade da fila
  `BILL > WAITER > QUICK` e não muda eventos, chamados, URLs NFC ou regras de ocupação.
- Não se alteram `main`, produção nem `TOORU_LP`.
- Testes: permutação e duplicatas, fallback, isolamento SQLite entre restaurantes,
  concorrência de versões, renderização e ordem do DOM, regressão dos três botões,
  typecheck, suite Node/SQL, build e CI.
- Aceite de homologação: salvar ordens diferentes em dois restaurantes; abrir suas
  tags em celulares; conferir a sequência, ausência de botões sem recursos habilitados
  e funcionamento de Garçom/Conta/Rápidos.
