/** Conteúdo que some aos poucos ao passar por baixo do logo pequeno (06/12/2026). Funções puras, testadas em
 *  services/api/test/vertice_nfc_floating_brand.test.ts. */
export const FADE_UNDER_BRAND_SELECTOR=[
 '.client-experience-intro > *',
 '.client-experience-actions > *',
 '.client-experience-main > :not(.client-experience-actions):not(.client-experience-intro):not(.client-hero):not(.client-swipe-hint)',
 '.client-experience-footer'
].join(',');
/** O bloco do Destaque (.client-hero) e o aviso de deslizar cuidam da própria opacidade (heroScroll.ts).
 *  Totalmente visível até 28 px abaixo da base do logo pequeno; some por completo 12 px acima dela. */
export function fadeForTop(top:number,band:number):number{
 const value=(top-(band-12))/40;
 return value<=0?0:value>=1?1:Math.round(value*100)/100;
}
