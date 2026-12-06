/** Fechamento suave dos painéis da página do cliente (pedido do proprietário, 06/12/2026): marca o painel aberto
 * para a animação de saída (clientMotion.css) e só então o remove. Sem animação para quem as desliga no aparelho. */
export const SHEET_EXIT_MS=260;
export function closeSheetSmoothly(done:()=>void){
 const overlay=document.querySelector<HTMLElement>('.client-app :is(.client-guest-overlay,.vertice-public-overlay):not(.is-closing)');
 if(!overlay||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){done();return;}
 overlay.classList.add('is-closing');
 window.setTimeout(done,SHEET_EXIT_MS);
}
