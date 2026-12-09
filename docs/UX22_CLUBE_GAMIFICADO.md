# UX22 — Clube NFC gamificado (design aprovado)

## Escopo e decisão
A opção 01 do estudo foi escolhida pelo proprietário: identidade adaptável ao restaurante, cards arredondados, saldo em destaque, próxima recompensa e estados visuais. Autorização: desenvolver e iniciar homologação, não produção. Baseline operacional ab7cd7381c9d3fc304bf15e990134e62fa0fb049, homolog 48092078486 e produção 48092898705 success; CI main 48092899171 success. REF-04B Safari adiada, manter testes; REF-05 pendente.

## Inclusão incremental
1. Reutilizar ClubSheet, client-guest-overlay, dados/contratos e fluxo de consulta/cadastro existente, sem novos requests ou bibliotecas.
2. Card saldo com estrela/medalha estática e cor primária real; contraste preto/branco calculado pela luminância, detalhes misturam primária e secundária com superfícies existentes, tipografia e cantos de tema existentes. Preservar modo efetivo atual da página (NFC atualmente fixa light; não adicionar toggle ou alterar tema global).
3. Próxima recompensa = menor custo estritamente acima do saldo, porcentagem limitada 0–100; quando todas alcançadas, indicar isso sem meta fictícia. Recompensas disponíveis, bloqueadas ou amanhã (limite de resgate diário); antes de consultar, estado desconhecido, não presumir saldo. Último ganho só se movimentação mais recente for EARN positiva; sem inventar frequência, missões, níveis, selos acumuláveis, fotos ou bônus.
4. Preservar expiração, histórico, regras, cadastro/aceite, prefill, consulta WhatsApp, privacidade, limite diário e resgate pela equipe com código WhatsApp. Sem botão de resgate direto. Sem mudança em API/DB, painel de gestão/equipe, cache ou dados. CSS escopado em .club-sheet, sem animação, blur ou CDN nova.
5. Regressão: suíte atual Clube e NFC, asserções de contraste com azul escuro e amarelo claro, estado antes da consulta, saldo parcial, zero, todas alcançadas com resgate já feito, progresso, overflow em 320/390, nenhuma gravação fora do contrato. Manter todos os checks de qualidade, navegador e budget (REF-04A). Teste físico e aprovação visual em homolog são complementares. Não declarar modo escuro NFC novo.
6. PR draft isolado; CI e navegador verdes no SHA exato, etiqueta proprietário vertice-backup-homolog, export D1 homolog criptografado e restore local, fast-forward apenas homolog e smoke. Sem produção sem autorização posterior. Rollback por versão aprovada; sem migration nova.

## Aceite
A aparência deve seguir as cores configuradas, números reais, recompensas reais e estados do servidor, sem informação fictícia; texto legível e sem overflow; fluxos atuais sem regressão. Resultado de CI e publicação ainda pendentes neste candidato. Nenhuma alteração em produção.
