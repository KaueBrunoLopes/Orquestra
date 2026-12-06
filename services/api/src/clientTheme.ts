/**
 * Tema da página do cliente (NFC) gerado por IA a partir da logo (pedido do proprietário, 06/12/2026).
 *
 * Segurança: a IA nunca escreve HTML, CSS ou URLs. Ela só escolhe itens de listas fechadas
 * (fontes, ícones, animações, fundos e estilos de botão definidos aqui), cores #RRGGBB e emojis
 * validados. Tudo o que vem da IA ou do Admin passa por sanitizeClientTheme antes de ser gravado
 * ou exibido. Este arquivo é compartilhado pela API e pela página do cliente (sem dependências).
 */
import {contrastRatio,normalizedColor} from './branding.ts';

/** Fontes do Google Fonts (já liberado pela CSP em style-src/font-src). A chave é o que se grava. */
export const THEME_FONTS={
 manrope:{family:'Manrope',google:'Manrope:wght@600;800',hint:'sem serifa moderna e neutra (padrão atual)'},
 montserrat:{family:'Montserrat',google:'Montserrat:wght@600;800',hint:'geométrica moderna, letras largas'},
 poppins:{family:'Poppins',google:'Poppins:wght@600;800',hint:'geométrica arredondada e amigável'},
 oswald:{family:'Oswald',google:'Oswald:wght@500;700',hint:'condensada forte, placa de lanchonete'},
 bebas:{family:'Bebas Neue',google:'Bebas+Neue',hint:'caixa-alta condensada e impactante, hamburgueria e street food'},
 anton:{family:'Anton',google:'Anton',hint:'muito pesada e condensada, pôster'},
 bungee:{family:'Bungee',google:'Bungee',hint:'letreiro urbano em blocos'},
 playfair:{family:'Playfair Display',google:'Playfair+Display:wght@600;800',hint:'serifada elegante de alto contraste, alta gastronomia'},
 dmserif:{family:'DM Serif Display',google:'DM+Serif+Display',hint:'serifada clássica e calorosa, bistrô'},
 cinzel:{family:'Cinzel',google:'Cinzel:wght@600;800',hint:'capitulares romanas, vinhos e cozinha italiana fina'},
 abril:{family:'Abril Fatface',google:'Abril+Fatface',hint:'didone gorda e retrô, café ou confeitaria vintage'},
 lobster:{family:'Lobster',google:'Lobster',hint:'script grossa retrô, pizzaria e diner'},
 pacifico:{family:'Pacifico',google:'Pacifico',hint:'script de surfe, praia, açaí e sorveteria'},
 dancing:{family:'Dancing Script',google:'Dancing+Script:wght@600;700',hint:'cursiva delicada, doceria e café'},
 kaushan:{family:'Kaushan Script',google:'Kaushan+Script',hint:'pincel caligráfico, churrasco ou cozinha oriental'},
 fredoka:{family:'Fredoka',google:'Fredoka:wght@500;700',hint:'arredondada divertida, sobremesas e público infantil'},
 righteous:{family:'Righteous',google:'Righteous',hint:'retrô anos 70, neon'},
 marker:{family:'Permanent Marker',google:'Permanent+Marker',hint:'pincel atômico e grafite, food truck'}
} as const;
export type ThemeFontKey=keyof typeof THEME_FONTS;

/** Ícones decorativos (nomes do lucide-react já usado no projeto). */
export const THEME_ICONS=['flame','flame-kindling','beef','drumstick','ham','sandwich','pizza','fish','fish-symbol','shell','soup','salad','cooking-pot','egg-fried','chef-hat','utensils-crossed','wheat','leaf','sprout','vegan','carrot','apple','cherry','citrus','grape','coffee','cup-soda','milk','glass-water','beer','hop','wine','martini','ice-cream-cone','ice-cream-bowl','cake','cake-slice','cookie','croissant','donut','dessert','candy','lollipop','popcorn','sparkles','star','sun','moon','waves','tree-palm','flower-2','clover','heart','crown','music','zap','snowflake','mountain','anchor'] as const;
export type ThemeIconKey=typeof THEME_ICONS[number];

export const THEME_MOTIONS={
 flutuar:'elementos sobem devagar, flutuando',
 chamas:'elementos tremulam e sobem como fogo ou fumaça',
 brilho:'elementos piscam como estrelas ou faíscas',
 ondas:'elementos balançam de um lado para o outro, como ondas',
 confete:'elementos caem devagar, como confete ou folhas',
 pulso:'elementos pulsam suavemente no lugar',
 parado:'sem movimento, só decoração'
} as const;
export type ThemeMotion=keyof typeof THEME_MOTIONS;

export const THEME_BACKGROUNDS={
 gradiente:'degradê diagonal entre as três cores',
 radial:'luz central que escurece nas bordas',
 aurora:'manchas de cor suaves e desfocadas, tipo aurora',
 listras:'listras diagonais sutis sobre a primeira cor',
 pontos:'pontilhado sutil sobre a primeira cor',
 liso:'cor única (a primeira)'
} as const;
export type ThemeBackground=keyof typeof THEME_BACKGROUNDS;

export const THEME_BUTTONS={vidro:'vidro fosco translúcido',solido:'botões sólidos na cor de apoio',contorno:'fundo leve com contorno marcado'} as const;
export type ThemeButtons=keyof typeof THEME_BUTTONS;
export const THEME_CORNERS=['reto','suave','redondo'] as const;
export type ThemeCorners=typeof THEME_CORNERS[number];
export const THEME_DENSITIES=['leve','media','intensa'] as const;
export type ThemeDensity=typeof THEME_DENSITIES[number];
export const THEME_TITLE_CASES=['normal','maiusculas'] as const;
export type ThemeTitleCase=typeof THEME_TITLE_CASES[number];
export const THEME_ACTIONS=['menu','waiter','bill'] as const;
export type ThemeAction=typeof THEME_ACTIONS[number];

export type ClientTheme={
 v:1;
 name:string;
 description:string;
 primaryColor:string;
 accentColor:string;
 background:{style:ThemeBackground;colors:[string,string,string]};
 font:ThemeFontKey;
 titleCase:ThemeTitleCase;
 icons:ThemeIconKey[];
 emojis:string[];
 motion:ThemeMotion;
 density:ThemeDensity;
 buttons:ThemeButtons;
 corners:ThemeCorners;
 actionEmojis:Partial<Record<ThemeAction,string>>;
};

export const THEME_LIMITS={nameMin:2,nameMax:40,descriptionMax:160,icons:5,emojisMin:1,emojis:6} as const;

const CONTROL=/[\u0000-\u001F\u007F-\u009F<>]/;
// Um emoji: pictograma (com seletor de variação e tom de pele opcionais), sequências ZWJ ou bandeira.
const EMOJI=/^(?:\p{Extended_Pictographic}️?\p{Emoji_Modifier}?(?:‍\p{Extended_Pictographic}️?\p{Emoji_Modifier}?)*|\p{Regional_Indicator}{2})$/u;

export function validThemeEmoji(value:unknown):value is string{
 return typeof value==='string'&&value.length>0&&value.length<=16&&EMOJI.test(value);
}
function cleanText(value:unknown,min:number,max:number):string|null{
 if(typeof value!=='string')return null;
 const text=value.replace(/\s+/g,' ').trim();
 if(text.length<min||text.length>max||CONTROL.test(text))return null;
 return text;
}
const has=<T extends string>(list:readonly T[]|Record<T,unknown>,value:unknown):value is T=>
 typeof value==='string'&&(Array.isArray(list)?(list as readonly string[]).includes(value):Object.prototype.hasOwnProperty.call(list,value));

/** Validação estrita: o que for gravado ou exibido tem exatamente este formato. */
export function sanitizeClientTheme(raw:unknown):ClientTheme|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const t=raw as Record<string,unknown>;
 if(t.v!==1)return null;
 const name=cleanText(t.name,THEME_LIMITS.nameMin,THEME_LIMITS.nameMax);
 const description=cleanText(t.description??'',0,THEME_LIMITS.descriptionMax);
 const primaryColor=normalizedColor(t.primaryColor),accentColor=normalizedColor(t.accentColor);
 const bg=t.background as Record<string,unknown>|undefined;
 const colors=Array.isArray(bg?.colors)&&bg!.colors.length===3?(bg!.colors as unknown[]).map(normalizedColor):null;
 if(!name||description===null||!primaryColor||!accentColor||!bg||!has(THEME_BACKGROUNDS,bg.style)||!colors||colors.some(c=>!c))return null;
 if(!has(THEME_FONTS,t.font)||!has(THEME_TITLE_CASES,t.titleCase)||!has(THEME_MOTIONS,t.motion)||!has(THEME_DENSITIES,t.density)
  ||!has(THEME_BUTTONS,t.buttons)||!has(THEME_CORNERS,t.corners))return null;
 if(!Array.isArray(t.icons)||t.icons.length>THEME_LIMITS.icons||!t.icons.every(i=>has(THEME_ICONS,i))||new Set(t.icons).size!==t.icons.length)return null;
 if(!Array.isArray(t.emojis)||t.emojis.length<THEME_LIMITS.emojisMin||t.emojis.length>THEME_LIMITS.emojis||!t.emojis.every(validThemeEmoji))return null;
 const actions=t.actionEmojis;
 if(!actions||typeof actions!=='object'||Array.isArray(actions))return null;
 const actionEmojis:Partial<Record<ThemeAction,string>>={};
 for(const [key,value] of Object.entries(actions as Record<string,unknown>)){
  if(!has(THEME_ACTIONS,key)||!validThemeEmoji(value))return null;
  actionEmojis[key]=value;
 }
 return {v:1,name,description,primaryColor,accentColor,
  background:{style:bg.style,colors:colors as [string,string,string]},
  font:t.font,titleCase:t.titleCase,icons:[...t.icons] as ThemeIconKey[],emojis:[...t.emojis] as string[],
  motion:t.motion,density:t.density,buttons:t.buttons,corners:t.corners,actionEmojis};
}

export function parseClientTheme(json:unknown):ClientTheme|null{
 if(typeof json!=='string'||!json)return null;
 try{return sanitizeClientTheme(JSON.parse(json));}catch{return null;}
}

/** Resposta da IA é tolerada com folga: campos inválidos viram o padrão e listas são filtradas.
 *  Depois disso o resultado ainda passa pela validação estrita. */
export function coerceSuggestion(raw:unknown,fallback:{primaryColor:string;accentColor:string}):ClientTheme|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const t=raw as Record<string,unknown>;
 const pick=<T extends string>(list:readonly T[]|Record<T,unknown>,value:unknown,def:T):T=>{
  const v=typeof value==='string'?value.trim().toLowerCase():value;
  return has(list,v)?v as T:def;
 };
 const color=(value:unknown,def:string)=>normalizedColor(typeof value==='string'?value.trim():value)??def;
 const primaryColor=color(t.primaryColor,fallback.primaryColor),accentColor=color(t.accentColor,fallback.accentColor);
 const bg=(t.background&&typeof t.background==='object'?t.background:{}) as Record<string,unknown>;
 const rawColors=Array.isArray(bg.colors)?bg.colors:[];
 const colors:[string,string,string]=[color(rawColors[0],primaryColor),color(rawColors[1],accentColor),color(rawColors[2],primaryColor)];
 const name=typeof t.name==='string'?t.name.replace(/[\u0000-\u001F\u007F-\u009F<>]/g,'').replace(/\s+/g,' ').trim().slice(0,THEME_LIMITS.nameMax):'';
 const description=typeof t.description==='string'?t.description.replace(/[\u0000-\u001F\u007F-\u009F<>]/g,'').replace(/\s+/g,' ').trim().slice(0,THEME_LIMITS.descriptionMax):'';
 const icons=[...new Set((Array.isArray(t.icons)?t.icons:[]).map(i=>typeof i==='string'?i.trim().toLowerCase():i).filter(i=>has(THEME_ICONS,i)))].slice(0,THEME_LIMITS.icons);
 const emojis=[...new Set((Array.isArray(t.emojis)?t.emojis:[]).map(e=>typeof e==='string'?e.trim():e).filter(validThemeEmoji))].slice(0,THEME_LIMITS.emojis);
 const actionEmojis:Partial<Record<ThemeAction,string>>={};
 if(t.actionEmojis&&typeof t.actionEmojis==='object')for(const key of THEME_ACTIONS){
  const value=(t.actionEmojis as Record<string,unknown>)[key];
  const trimmed=typeof value==='string'?value.trim():value;
  if(validThemeEmoji(trimmed))actionEmojis[key]=trimmed;
 }
 return sanitizeClientTheme({v:1,name:name.length>=THEME_LIMITS.nameMin?name:'Sugestão',description,primaryColor,accentColor,
  background:{style:pick(THEME_BACKGROUNDS,bg.style,'gradiente'),colors},
  font:pick(THEME_FONTS,t.font,'manrope'),titleCase:pick(THEME_TITLE_CASES,t.titleCase,'normal'),
  icons,emojis:emojis.length?emojis:['✨'],motion:pick(THEME_MOTIONS,t.motion,'flutuar'),density:pick(THEME_DENSITIES,t.density,'media'),
  buttons:pick(THEME_BUTTONS,t.buttons,'vidro'),corners:pick(THEME_CORNERS,t.corners,'suave'),actionEmojis});
}

/** Cor do texto sobre o fundo do tema: branco ou grafite, o que tiver mais contraste com a cor média. */
export function themeInk(theme:Pick<ClientTheme,'background'>):'#FFFFFF'|'#15181F'{
 const [a,b,c]=theme.background.colors;
 const worstWhite=Math.min(contrastRatio(a,'#FFFFFF'),contrastRatio(b,'#FFFFFF'),contrastRatio(c,'#FFFFFF'));
 const worstDark=Math.min(contrastRatio(a,'#15181F'),contrastRatio(b,'#15181F'),contrastRatio(c,'#15181F'));
 return worstWhite>=worstDark?'#FFFFFF':'#15181F';
}

export function themeFontHref(font:ThemeFontKey):string{
 return `https://fonts.googleapis.com/css2?family=${THEME_FONTS[font].google}&display=swap`;
}

/** Instruções para o modelo. Os catálogos vão no texto para que a IA só escolha o que existe. */
export function themePrompt(input:{restaurantName:string;primaryColor:string;accentColor:string;hasLogo:boolean}):{system:string;user:string}{
 const fonts=Object.entries(THEME_FONTS).map(([k,v])=>`${k} (${v.hint})`).join('; ');
 const motions=Object.entries(THEME_MOTIONS).map(([k,v])=>`${k} (${v})`).join('; ');
 const backgrounds=Object.entries(THEME_BACKGROUNDS).map(([k,v])=>`${k} (${v})`).join('; ');
 const buttons=Object.entries(THEME_BUTTONS).map(([k,v])=>`${k} (${v})`).join('; ');
 const system=[
  'You are a senior brand designer creating themes for a restaurant\'s mobile table page (the page a guest opens by tapping an NFC tag on the table).',
  'Return ONLY a JSON object: {"suggestions":[theme,theme,theme]} with exactly 3 clearly different themes.',
  'Each theme has: name (2-40 chars, Brazilian Portuguese, catchy), description (max 160 chars, Brazilian Portuguese, explain the idea to the restaurant owner),',
  'primaryColor and accentColor (#RRGGBB), background {style, colors:[3 x #RRGGBB]}, font, titleCase, icons (0-5), emojis (1-6 single emojis), motion, density, buttons, corners,',
  'actionEmojis {menu, waiter, bill} (one emoji each, related to the restaurant, e.g. 🍔 for the menu of a burger place).',
  `font must be one of: ${fonts}. Choose the font whose style is closest to the lettering of the logo.`,
  'titleCase: "maiusculas" when the logo lettering is all caps, otherwise "normal".',
  `icons must come from this list only: ${THEME_ICONS.join(', ')}. Pick icons that echo shapes and motifs of the logo and the cuisine (e.g. flames in the logo -> flame, flame-kindling).`,
  `motion must be one of: ${motions}.`,
  `background.style must be one of: ${backgrounds}.`,
  `buttons must be one of: ${buttons}. corners: reto, suave or redondo. density: leve, media or intensa.`,
  'Colors must come from the logo palette or harmonize with it; keep text readable (strong contrast between background colors and either white or dark text).',
  'The logo is displayed on top of the background: keep strong contrast with the logo\'s own colors so it stays visible (e.g. a logo with white lettering needs a dark background).',
  'Theme 1: faithful to the logo. Theme 2: bolder and more playful. Theme 3: a creative new aesthetic that still fits the brand.',
  'Never include URLs, HTML, CSS or any field not listed.'
 ].join('\n');
 const user=[
  `Restaurant name: ${input.restaurantName.slice(0,120)}.`,
  `Current colors: primary ${input.primaryColor}, accent ${input.accentColor}.`,
  input.hasLogo?'The attached image is the restaurant logo. Study its colors, symbols and lettering.':'No logo image is available: base the themes on the restaurant name and current colors.',
  'Create the 3 themes now.'
 ].join('\n');
 return {system,user};
}

/** Esquema enviado ao modelo (quando ele aceita JSON mode). A validação real é a do servidor. */
export const THEME_RESPONSE_SCHEMA={
 type:'object',
 properties:{suggestions:{type:'array',minItems:3,maxItems:3,items:{type:'object',properties:{
  name:{type:'string'},description:{type:'string'},primaryColor:{type:'string'},accentColor:{type:'string'},
  background:{type:'object',properties:{style:{type:'string',enum:Object.keys(THEME_BACKGROUNDS)},colors:{type:'array',items:{type:'string'},minItems:3,maxItems:3}},required:['style','colors']},
  font:{type:'string',enum:Object.keys(THEME_FONTS)},titleCase:{type:'string',enum:[...THEME_TITLE_CASES]},
  icons:{type:'array',items:{type:'string',enum:[...THEME_ICONS]},maxItems:5},emojis:{type:'array',items:{type:'string'},minItems:1,maxItems:6},
  motion:{type:'string',enum:Object.keys(THEME_MOTIONS)},density:{type:'string',enum:[...THEME_DENSITIES]},
  buttons:{type:'string',enum:Object.keys(THEME_BUTTONS)},corners:{type:'string',enum:[...THEME_CORNERS]},
  actionEmojis:{type:'object',properties:{menu:{type:'string'},waiter:{type:'string'},bill:{type:'string'}}}
 },required:['name','description','primaryColor','accentColor','background','font','titleCase','icons','emojis','motion','density','buttons','corners','actionEmojis']}}},
 required:['suggestions']
} as const;
