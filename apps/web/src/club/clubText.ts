/** Textos do Clube de Benefícios usados no NFC, no /equipe e no painel do restaurante.
 * O regulamento é gerado das regras salvas (decisão de 06/12/2026: sem regulamento escrito à mão). */
export type ClubRules={programName:string;earnMode:'AMOUNT'|'VISIT'|'BOTH';pointsPerReal:number;visitPoints:number;validityMonths:number;rulesNote:string};
export type ClubReward={id:string;name:string;description:string;pointsCost:number};

const plural=(n:number,one:string,many:string)=>`${n.toLocaleString('pt-BR')} ${n===1?one:many}`;
export const pointsLabel=(n:number)=>plural(n,'ponto','pontos');
export const dateLabel=(iso:string)=>new Date(iso).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric'});
export const dateTimeLabel=(iso:string)=>new Date(iso).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
export const moneyLabel=(cents:number)=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});

export function earnSummary(r:Pick<ClubRules,'earnMode'|'pointsPerReal'|'visitPoints'>){
 const amount=`${pointsLabel(r.pointsPerReal)} a cada R$ 1,00 gasto`,visit=`${pointsLabel(r.visitPoints)} por visita (uma por dia)`;
 return r.earnMode==='AMOUNT'?amount:r.earnMode==='VISIT'?visit:`${amount} ou ${visit}`;
}
export function clubRulesText(r:ClubRules):string[]{
 return [
  `Você ganha ${earnSummary(r)}. Os pontos são lançados pela equipe do restaurante.`,
  ...(r.earnMode!=='VISIT'?['Valores quebrados são arredondados para baixo (exemplo: R$ 25,90 vale 25 vezes os pontos por real).']:[]),
  `Os pontos valem por ${plural(r.validityMonths,'mês','meses')} a partir do dia em que foram ganhos. Os que vencem primeiro são usados primeiro, e avisamos quando faltarem 30 dias.`,
  'Para trocar pontos por uma recompensa, peça à equipe. Você recebe um código pelo WhatsApp e informa esse código ao atendente.',
  'Limite de uma recompensa por dia. Pontos não valem dinheiro nem podem ser transferidos.',
  'O restaurante pode mudar as regras e as recompensas. Regras novas valem para os próximos lançamentos; pontos já ganhos continuam valendo até o vencimento.',
  'Você pode pedir ao restaurante para sair do Clube e apagar seu cadastro a qualquer momento. Seus dados não são usados para propaganda.',
  ...(r.rulesNote.trim()?[r.rulesNote.trim()]:[])
 ];
}
/** Conferência rápida antes de enviar (o servidor valida de novo): DDD + número, ou número com DDI. */
export function phoneDigitsOk(raw:string){
 const d=raw.replace(/\D/g,'');
 return d.length>=10&&d.length<=15;
}
export const clubErrorText:Record<string,string>={
 VERTICE_CLUB_NOT_AVAILABLE:'O Clube de Benefícios não está disponível neste restaurante.',
 VERTICE_CLUB_PAUSED:'O Clube está pausado. O restaurante pode reativá-lo em Clube de Benefícios.',
 CLUB_PHONE_INVALID:'Confira o número de WhatsApp com DDD.',
 CLUB_JOIN_UNAVAILABLE:'O cadastro de novos clientes ainda não foi liberado neste ambiente.',
 CUSTOMER_DATA_KEY_UNAVAILABLE:'A chave de proteção de dados dos clientes não está configurada no servidor.',
 RATE_LIMITED:'Muitas consultas seguidas. Aguarde um minuto e tente de novo.',
 CLUB_SEARCH_INVALID:'Digite pelo menos 2 letras do nome ou 3 números do WhatsApp.',
 CLUB_MESSAGE_INVALID:'Escolha uma das mensagens do Clube.',
 CLUB_NOTHING_EXPIRING:'Este cliente não tem pontos vencendo nos próximos 30 dias.',
 CLUB_NO_REWARD_READY:'O saldo deste cliente ainda não alcança nenhuma recompensa ativa.',
 CLUB_DESK_PIN_REQUIRED:'Digite o PIN de quem está atendendo para continuar.',
 VERTICE_CLUB_DESK_UNAVAILABLE:'Para lançar pontos aqui, a TOORU precisa ligar o módulo Equipe e a gerência cadastrar os funcionários com PIN.',
 INVALID_CREDENTIALS:'Funcionário ou PIN incorreto.',
 STAFF_PIN_LOCKED:'PIN bloqueado por 15 minutos depois de muitas tentativas erradas.'
};

/** +5511999990000 vira (11) 99999-0000 para o campo; outros países ficam como vieram. */
export function phoneForInput(stored:string){
 const m=/^\+55(\d{2})(\d{4,5})(\d{4})$/.exec(stored);
 return m?`(${m[1]}) ${m[2]}-${m[3]}`:stored;
}
