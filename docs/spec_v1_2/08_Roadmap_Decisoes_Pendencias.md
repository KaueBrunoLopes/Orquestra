> **TOORU — MVP Atendimento para Restaurantes | Versão documental 1.2 | 17/11/2026**  
> **Situação:** especificação para revisão; **não** autoriza programação, criação de repositório, configuração de Cloudflare ou publicação.  
> **Legenda:** **[A]** aprovado nas rodadas; **[P]** proposta técnica aprovada conceitualmente, dependente de detalhamento/testes; **[V]** requer verificação externa ou prova; **[J]** requer validação jurídica.

# 08 — Roadmap, registro de decisões e verificações

## 1. Registro consolidado DEC-001 a DEC-046
| ID | Decisão aprovada |
|---|---|
| 001 | Uma unidade física por restaurante |
| 002 | Login operacional compartilhado, sessões independentes |
| 003 | Mesa ocupada ao abrir a URL pública em navegador real (meio físico atualizado para NFC pela DEC-045) |
| 004 | Conta atendida libera mesa |
| 005 | Um pendente por tipo e ocupação |
| 006 | Pedir conta apenas notifica |
| 007 | Alertas visuais e sonoros; push inicialmente considerado |
| 008 | Só TOORU cria mesas e emite identificadores físicos (NFC, conforme DEC-045) |
| 009 | Funcionário marca chamado atendido |
| 010 | Piloto com um restaurante |
| 011 | Reutilizar ocupação ativa ao reabrir QR |
| 012 | Concluir conta encerra outras pendências |
| 013 | Liberação manual excepcional |
| 014 | Token aleatório e rate limits |
| 015 | Senha forte e sessões independentes |
| 016 | Adiar push; priorizar painel aberto (substitui escopo push de 007) |
| 017 | Cada dispositivo vê somente seus chamados |
| 018 | Sessão antiga bloqueada após liberação |
| 019 | Sem sinalização por inatividade |
| 020 | Sessão restaurante até 24h |
| 021 | TOORU admin com MFA individual |
| 022 | TOORU pode bloquear identificação física e redefinir acesso, preservando URL NFC conforme DEC-045 |
| 023 | Grade no MVP, mapa depois |
| 024 | Verde livre, azul ocupado, vermelho chamado |
| 025 | Som configurável |
| 026 | Qualquer dispositivo autenticado pode liberar mesa |
| 027 | Só TOORU altera marca e cardápio |
| 028 | Histórico operacional (prazo alterado para fechamento mensal pela DEC-046) |
| 029 | Pedidos de conta primeiro |
| 030 | Cliente vê status sem cronômetro |
| 031 | Som ligar/desligar e escolher som (detalha 025) |
| 032 | Liberação manual encerra pendências com motivo |
| 033 | Redefinir acesso revoga sessões e libera mesa, **sem** modificar URL NFC (DEC-045) |
| 034 | Histórico com consulta e CSV |
| 035 | Até 3 dispositivos operacionais simultâneos |
| 036 | Sem offline; aviso e recuperação ao reconectar |
| 037 | Backup diário e teste de restauração |
| 038 | Homologação e publicação manual |
| 039 | Quarto dispositivo bloqueado; orientar encerrar sessão |
| 040 | Aviso 15min antes de expirar 24h |
| 041 | Bloqueio TOORU revoga sessões, encerra chamados e impede acessos |
| 042 | Logs segurança/auditoria 30 dias |
| 043 | Teste de restauração mensal |
| 044 | Simulação interna antes de restaurante real |
| 045 | Meio físico principal é a tag NFC, com URL HTTPS **fixa e permanente por tag**; não regravar ou mudar links em renovações de sessão |
| 046 | Histórico de chamados por **mês calendário** de criação; limpar registros elegíveis **a partir do dia 5 do mês seguinte**, preservando chamados pendentes |

## 2. Soluções P01–P06 aprovadas conceitualmente
P01 GET sem efeito e POST na inicialização; P02 restrições, idempotência e participantes; P03 arquitetura Cloudflare com verificação de cotas; P04 backup diário + Time Travel quando disponível, retenção inicial 7d, metas propostas RPO/RTO; P05 contratos de API/eventos e padrões de UI; P06 política LGPD preliminar com validação jurídica.

## 3. Roadmap de implementação FUTURA (não autorizado)
F0 finalizar artefatos verificáveis e aprovação; F1 fundação e ambientes; F2 autenticação e dados; F3 API e ocupação/chamados; F4 tempo real e painel restaurante; F5 cliente QR e admin; F6 testes/segurança/backup; F7 simulação; F8 homologação; F9 piloto real. Cada fase terá evidências, aceite e rollback.

## 4. Registro de verificações pendentes
| ID | Verificação | Evidência exigida |
|---|---|---|
| V01 | Quotas/preços Cloudflare na conta real | Planos e limites documentados |
| V02 | DO WebSocket hibernation, D1 Time Travel e exportação | Prova em homologação |
| V03 | Consumo com 3 operadores e clientes simulados | Relatório de carga |
| V04 | OpenAPI completo e esquemas de erro | Arquivo revisado |
| V05 | DDL, migrações, transações e outbox | Revisão técnica e testes |
| V06 | Protótipos navegáveis e acessibilidade | Aceite de UX |
| V07 | MFA, cookies, sessão e controles antiabuso | Revisão de segurança |
| V08 | Backup externo, restauração, RPO/RTO | Teste documentado |
| V09 | LGPD, papéis e contratos | Revisão jurídica |
| V10 | Retenção de dados em backups e CSV | Testes de expurgo |
| V11 | Procedimentos e SLA de suporte | Manual e acordo aprovado |
| V12 | Critérios de aceite e aprovação de piloto | Evidências e assinatura |

## 5. Portão de autorização
**Não programar** até que o usuário aprove expressamente a implementação após análise deste pacote e resolução das verificações bloqueantes. Aprovação das soluções P01–P06 não é autorização para código, GitHub ou Cloudflare.


---
**Atualização v1.2:** consultar o documento `14_NFC_URL_Fixa_Retencao_Mensal.md`, que prevalece sobre referências anteriores a QR rotativo e histórico móvel de 30 dias. Permanecem vigentes DEC-001–DEC-044 nos demais aspectos; DEC-045 e DEC-046 detalham e substituem as regras de identificação física e retenção operacional.


## 6. Precedência e impacto das novas decisões [A]
- **DEC-045 substitui** a ideia de QR Code dinâmico da DEC-022 e DEC-033. O acesso físico passa a ser **NFC**; o link de cada tag **não muda**. A função administrativa anteriormente chamada “renovar QR” passa a **redefinir credenciais/sessões da tag**: revoga sessões, encerra chamados e libera mesa, **sem trocar o link**. QR visual fica opcional e sempre espelha a URL daquela tag.
- **DEC-046 substitui** o histórico rolante de 30 dias da DEC-028 e DEC-034 (apenas na janela de histórico). O relatório e CSV são mensais, com expurgo iniciado dia 5 do próximo mês. **DEC-042 permanece**: auditoria e logs de segurança por 30 dias corridos.
- **Pontos operacionais assumidos como proposta:** mês definido pelo instante de **abertura do chamado** no fuso configurado do restaurante; início programado dia 5 às 03h locais; exceção para pendentes. Pormenores devem ser revisados na validação do desenho.
- **Risco não eliminável por reinicialização lógica:** cópia da URL estática permite uso remoto; original e cópia têm o mesmo destino. Suspender tag bloqueia ambos. Criptografia dinâmica NFC exigiria outro tipo de hardware e é fora do MVP.
- **Verificações adicionais:** V17 compatibilidade física NFC iOS/Android; V18 integridade e isolamento na limpeza mensal; V19 segurança e limites de URL permanente; V20 agendamento/custo de expurgo e rollback. Ver o documento 14.
