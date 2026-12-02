import {useEffect,useRef,useState} from 'react';
/** Invalidation-only stream. Always requery the authorised snapshot; no queued writes. */
export function useStaffStream(enabled:boolean,onRefresh:()=>void){
 const cb=useRef(onRefresh);cb.current=onRefresh;
 const [status,setStatus]=useState<'offline'|'connecting'|'live'|'fallback'>('connecting');
 useEffect(()=>{
  if(!enabled)return;
  let stopped=false,socket:WebSocket|null=null,reconnect=0,poll=0,debounce=0,attempt=0,lastVersion=-1;
  const visible=()=>!document.hidden&&navigator.onLine;
  const clear=()=>{window.clearTimeout(reconnect);window.clearTimeout(debounce);window.clearInterval(poll);reconnect=poll=debounce=0;};
  const refresh=()=>{if(!stopped&&visible()){window.clearTimeout(debounce);debounce=window.setTimeout(()=>cb.current(),200);}};
  function start(){
   if(stopped)return;clear();
   if(!visible()){setStatus(navigator.onLine?'fallback':'offline');return;}
   setStatus('connecting');
   const protocol=location.protocol==='https:'?'wss:':'ws:';
   const ws=new WebSocket(protocol+'//'+location.host+'/api/v1/vertice/stream');socket=ws;
   ws.onopen=()=>{if(stopped||socket!==ws)return;attempt=0;lastVersion=-1;setStatus('live');refresh();};
   ws.onmessage=e=>{if(stopped||socket!==ws||typeof e.data!=='string')return;try{const msg=JSON.parse(e.data);if(msg.type==='sync.required'&&(msg.version!==lastVersion||msg.version===0)){lastVersion=msg.version;refresh();}}catch{}};
   ws.onerror=()=>{if(socket===ws)ws.close();};
   ws.onclose=e=>{if(stopped||socket!==ws)return;socket=null;if(!visible())return;setStatus('fallback');refresh();if(e.code===1008)return;
    reconnect=window.setTimeout(start,Math.min(30000,1000*2**Math.min(attempt++,5)));};
   // A slow reconciliation catches lost invalidations. Never poll hidden/offline pages.
   poll=window.setInterval(()=>{if(visible())refresh();},60000);
  }
  const resume=()=>{const old=socket;socket=null;old?.close();clear();if(visible()){refresh();start();}else setStatus(navigator.onLine?'fallback':'offline');};
  document.addEventListener('visibilitychange',resume);window.addEventListener('online',resume);window.addEventListener('offline',resume);
  start();return()=>{stopped=true;clear();const old=socket;socket=null;old?.close();document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',resume);window.removeEventListener('offline',resume);};
 },[enabled]);
 return status;
}
