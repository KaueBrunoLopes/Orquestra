import {useEffect,useMemo,type CSSProperties} from 'react';
import {
 Flame,FlameKindling,Beef,Drumstick,Ham,Sandwich,Pizza,Fish,FishSymbol,Shell,Soup,Salad,CookingPot,EggFried,ChefHat,UtensilsCrossed,
 Wheat,Leaf,Sprout,Vegan,Carrot,Apple,Cherry,Citrus,Grape,Coffee,CupSoda,Milk,GlassWater,Beer,Hop,Wine,Martini,IceCreamCone,IceCreamBowl,
 Cake,CakeSlice,Cookie,Croissant,Donut,Dessert,Candy,Lollipop,Popcorn,Sparkles,Star,Sun,Moon,Waves,TreePalm,Flower2,Clover,Heart,Crown,
 Music,Zap,Snowflake,Mountain,Anchor,type LucideIcon
} from 'lucide-react';
import {THEME_FONTS,themeFontHref,themeInk,type ClientTheme,type ThemeIconKey} from '../../../../services/api/src/clientTheme';
import './clientTheme.css';

/** Tema da página do cliente sugerido por IA a partir da logo (pedido do proprietário, 06/12/2026).
 *  Só decoração: nenhum botão, texto ou regra de atendimento muda. Ícones e emojis ficam atrás dos botões
 *  (o vidro os desfoca), escondidos de leitores de tela e parados para quem desliga animações. */
const ICONS:Record<ThemeIconKey,LucideIcon>={
 'flame':Flame,'flame-kindling':FlameKindling,'beef':Beef,'drumstick':Drumstick,'ham':Ham,'sandwich':Sandwich,'pizza':Pizza,'fish':Fish,
 'fish-symbol':FishSymbol,'shell':Shell,'soup':Soup,'salad':Salad,'cooking-pot':CookingPot,'egg-fried':EggFried,'chef-hat':ChefHat,
 'utensils-crossed':UtensilsCrossed,'wheat':Wheat,'leaf':Leaf,'sprout':Sprout,'vegan':Vegan,'carrot':Carrot,'apple':Apple,'cherry':Cherry,
 'citrus':Citrus,'grape':Grape,'coffee':Coffee,'cup-soda':CupSoda,'milk':Milk,'glass-water':GlassWater,'beer':Beer,'hop':Hop,'wine':Wine,
 'martini':Martini,'ice-cream-cone':IceCreamCone,'ice-cream-bowl':IceCreamBowl,'cake':Cake,'cake-slice':CakeSlice,'cookie':Cookie,
 'croissant':Croissant,'donut':Donut,'dessert':Dessert,'candy':Candy,'lollipop':Lollipop,'popcorn':Popcorn,'sparkles':Sparkles,'star':Star,
 'sun':Sun,'moon':Moon,'waves':Waves,'tree-palm':TreePalm,'flower-2':Flower2,'clover':Clover,'heart':Heart,'crown':Crown,'music':Music,
 'zap':Zap,'snowflake':Snowflake,'mountain':Mountain,'anchor':Anchor
};
const COUNT={leve:7,media:12,intensa:18} as const;

/** Posições estáveis (mesmo tema = mesmo desenho), sem Math.random a cada renderização. */
function seeded(seed:string){
 let h=2166136261;
 for(let i=0;i<seed.length;i++){h^=seed.charCodeAt(i);h=Math.imul(h,16777619);}
 return ()=>{h+=0x6D2B79F5;let t=h;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
}

/** Atributos e variáveis CSS do tema para a raiz .client-experience (página real e prévia do Admin). */
export function themeRootProps(theme:ClientTheme|null|undefined,hasCover:boolean):{style:CSSProperties;attrs:Record<string,string>}{
 if(!theme)return {style:{},attrs:{}};
 const [c1,c2,c3]=theme.background.colors;
 const style:Record<string,string>={
  '--theme-bg-1':c1,'--theme-bg-2':c2,'--theme-bg-3':c3,'--theme-ink':themeInk(theme),
  '--theme-font':`'${THEME_FONTS[theme.font].family}'`
 };
 for(const [action,emoji] of Object.entries(theme.actionEmojis))if(emoji)style[`--theme-emoji-${action}`]=JSON.stringify(emoji);
 if(theme.emojis[0])style['--theme-emoji-chip']=JSON.stringify(theme.emojis[0]+' ');
 const attrs:Record<string,string>={
  'data-theme':'ai','data-theme-font':theme.font,'data-theme-case':theme.titleCase,'data-theme-buttons':theme.buttons,
  'data-theme-corners':theme.corners,'data-theme-motion':theme.motion,'data-theme-ink':themeInk(theme)==='#FFFFFF'?'light':'dark'
 };
 for(const action of Object.keys(theme.actionEmojis))attrs['data-theme-emoji-'+action]='true';
 // Com capa cadastrada a foto continua sendo o fundo; o tema entra nos detalhes.
 if(!hasCover)attrs['data-theme-bg']=theme.background.style;
 return {style:style as CSSProperties,attrs};
}

/** Carrega a fonte do tema (Google Fonts, já liberado pela CSP) uma única vez por página. */
export function useThemeFont(theme:ClientTheme|null|undefined){
 const font=theme?.font;
 useEffect(()=>{
  if(!font||font==='manrope'||typeof document==='undefined')return;
  const id='client-theme-font-'+font;
  if(document.getElementById(id))return;
  const link=document.createElement('link');
  link.id=id;link.rel='stylesheet';link.href=themeFontHref(font);
  link.dataset.fontStatus='pending';link.addEventListener('load',()=>{link.dataset.fontStatus='loaded';},{once:true});link.addEventListener('error',()=>{link.dataset.fontStatus='error';},{once:true});
  document.head.appendChild(link);
 },[font]);
}

export function ClientThemeDecor({theme}:{theme:ClientTheme|null|undefined}){
 const items=useMemo(()=>{
  if(!theme)return [];
  const symbols:Array<{icon?:ThemeIconKey;emoji?:string}>=[...theme.icons.map(icon=>({icon})),...theme.emojis.map(emoji=>({emoji}))];
  if(!symbols.length)return [];
  const random=seeded(theme.name+theme.motion+theme.density);
  return Array.from({length:COUNT[theme.density]},(_,i)=>({
   ...symbols[i%symbols.length],
   key:i,
   left:(i*37+random()*24)%100,
   top:random()*96,
   size:18+Math.round(random()*24),
   delay:-(random()*12),
   duration:theme.motion==='confete'?12+random()*10:theme.motion==='chamas'?2.4+random()*2:4+random()*5,
   tilt:Math.round(random()*40-20)
  }));
 },[theme]);
 if(!theme||!items.length)return null;
 return <div className="client-theme-decor" aria-hidden="true">
  {items.map(item=>{
   const Icon=item.icon?ICONS[item.icon]:null;
   const style={'--x':`${item.left}%`,'--y':`${item.top}%`,'--size':`${item.size}px`,'--delay':`${item.delay}s`,'--duration':`${item.duration}s`,'--tilt':`${item.tilt}deg`} as CSSProperties;
   return <span key={item.key} className={Icon?'client-theme-symbol is-icon':'client-theme-symbol is-emoji'} style={style}>
    {Icon?<Icon size={item.size} strokeWidth={1.6}/>:item.emoji}
   </span>;
  })}
 </div>;
}
