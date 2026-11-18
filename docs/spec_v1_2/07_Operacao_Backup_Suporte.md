> **TOORU — MVP Atendimento para Restaurantes | Versão documental 1.2 | 17/11/2026**  
> **Situação:** especificação para revisão; **não** autoriza programação, criação de repositório, configuração de Cloudflare ou publicação.  
> **Legenda:** **[A]** aprovado nas rodadas; **[P]** proposta técnica aprovada conceitualmente, dependente de detalhamento/testes; **[V]** requer verificação externa ou prova; **[J]** requer validação jurídica.

# 07 — Operação, contingência, backup e suporte

## 1. Rotina operacional
Equipe faz login compartilhado em até três dispositivos; quarto login bloqueado até encerrar sessão existente. Avisar expiração aos 23h45; sessão expira às 24h. Painel exibe conectividade e recupera estado ao reconectar [A].

## 2. Incidentes
Internet indisponível: exibir aviso e usar atendimento convencional. WebSocket falha: reconectar e sincronizar snapshot D1. D1 falha: não confirmar escrita. Tag NFC abusada: TOORU bloqueia ou redefine sessões, revoga credenciais e encerra pendências, sem trocar URL. Publicação com erro: rollback controlado de código; dados/migrações requerem plano separado [A/P].

## 3. Backup
Backup diário protegido fora do banco principal; retenção inicial proposta de 7 dias; teste de restauração mensal após piloto [A/P]. Time Travel D1 é complemento condicionado a plano e janela efetivos [V]. Restaurar primeiro em banco isolado, validar contagens/FKs/invariantes, aplicar expurgo de dados vencidos e documentar resultado.

## 4. Objetivos de recuperação propostos [P]
RPO máximo por cópia diária: até 24h em cenário sem recuperação pontual; buscar ponto anterior à falha quando Time Travel estiver disponível. RTO-alvo de 4h para incidentes comuns. Não são garantias e exigem teste. Chamados em aberto requerem procedimento de reconciliação e comunicação ao restaurante.

## 5. Implantação
Desenvolvimento local → homologação isolada → testes → aprovação manual → produção. Migrações compatíveis, backups anteriores a mudanças, monitoramento pós-publicação. GitHub privado e CI/CD propostos, não criados [A/P].

## 6. Suporte
Manual restaurante: login, painel, chamado, liberação, sons, histórico mensal, exportação até dia 4, desconexão. Manual TOORU: cadastro, marca, cardápio, mesas, tags NFC, URL permanente, bloqueio, MFA, suporte e auditoria. Documentar contatos e tempos de resposta contratados antes de vender [V].

## 7. Verificações [V]
Testar exportação/restauração D1, custo de armazenamento externo, permissões, recuperação real, comportamento de navegador com som, e procedimento de revogação de sessões em todos os dispositivos.


---
**Atualização v1.2:** consultar o documento `14_NFC_URL_Fixa_Retencao_Mensal.md`, que prevalece sobre referências anteriores a QR rotativo e histórico móvel de 30 dias. Permanecem vigentes DEC-001–DEC-044 nos demais aspectos; DEC-045 e DEC-046 detalham e substituem as regras de identificação física e retenção operacional.


## Atualização v1.2 — fechamento mensal [A/PR]
- **Periodicidade:** rotina automática iniciada em 05 de cada mês no fuso local da unidade; recomendação operacional de execução após 03h locais para reduzir impacto [PR].
- **Elegibilidade:** chamados criados no mês calendário anterior e já finalizados. Não apagar pendentes, mesmo antigos. Registros de meses ainda mais antigos são varridos em retentativas, quando finalizados.
- **Procedimento:** registrar início/resultado em telemetria administrativa mínima, eliminar participantes/eventos dependentes com integridade, executar em lotes e de modo idempotente, retentar em caso de erro; não depender da interface do funcionário estar aberta.
- **CSV:** histórico deve ser exportado até o dia 4 do mês seguinte caso o restaurante deseje arquivar. Exportações não são armazenamento permanente gerenciado pela TOORU.
- **Backup/restore:** após recuperar banco antigo, reaplicar a política mensal antes de reabrir consultas; tratar credenciais e epochs de tag para não permitir sessões revogadas.
- **Logs de auditoria:** expurgo independente após 30 dias corridos do evento, não incluído na limpeza mensal.
