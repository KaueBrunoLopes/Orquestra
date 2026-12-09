import {useEffect,useState} from 'react';
/** Imagem real, sem background CSS em camada negativa; fallback de cor e uma tentativa em falha transitória. */
export function ClientCover({src}:{src:string|null|undefined}){
 const [failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!failed||attempt!==0)return;
  const timer=window.setTimeout(()=>{setAttempt(1);setFailed(false);},1200);
  return ()=>window.clearTimeout(timer);
 },[failed,attempt]);
 if(!src)return null;
 if(failed)return attempt===0?<span hidden data-client-cover-pending={src}/>:null;
 return <div className="client-experience-backdrop" aria-hidden="true">
  <img key={attempt} className="client-cover-image" src={src} alt="" loading="eager" fetchPriority="high" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={()=>setFailed(true)}/>
 </div>;
}
