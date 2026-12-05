import {useEffect,useState} from 'react';

export type ColorScheme='light'|'dark';
/** Tema do aparelho (prefers-color-scheme). Só leitura: nada é gravado, adequado a celulares de clientes e aparelhos compartilhados. */
export function useSystemColorScheme():ColorScheme{
 const query=()=>typeof window!=='undefined'&&typeof window.matchMedia==='function'?window.matchMedia('(prefers-color-scheme: dark)'):null;
 const [scheme,setScheme]=useState<ColorScheme>(()=>query()?.matches?'dark':'light');
 useEffect(()=>{
  const media=query();
  if(!media)return;
  const update=()=>setScheme(media.matches?'dark':'light');
  update();
  media.addEventListener?.('change',update);
  return()=>media.removeEventListener?.('change',update);
 },[]);
 return scheme;
}
