/** UX21: fechamento imediato; não há timer, busca no DOM ou classe de saída.
 * Mantém a assinatura utilizada pelos callbacks estáveis da página do cliente. */
export const SHEET_EXIT_MS=0;
export function closeSheetSmoothly(done:()=>void){done();}
