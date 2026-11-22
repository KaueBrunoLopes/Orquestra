/** Audio operacional: um único AudioContext por painel, liberado somente por gesto real. */
export class RestaurantNotificationSound {
 private context:AudioContext|null=null;

 get ready():boolean{return this.context?.state==='running';}

 async unlock():Promise<boolean>{
  try{
   const Ctor=window.AudioContext||(window as Window&{webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
   if(!Ctor)return false;
   if(!this.context||this.context.state==='closed')this.context=new Ctor();
   if(this.context.state!=='running')await this.context.resume();
   return this.context.state==='running';
  }catch{return false;}
 }

 async play(id:string):Promise<boolean>{
  const ctx=this.context;
  if(!ctx)return false;
  try{
   // Após segundo plano, o navegador pode suspender o contexto já liberado.
   if(ctx.state!=='running'){
    if(ctx.state==='closed')return false;
    await ctx.resume();
   }
   if(ctx.state!=='running')return false;
   const osc=ctx.createOscillator(),gain=ctx.createGain(),start=ctx.currentTime;
   osc.type=id==='classic'?'triangle':'sine';
   osc.frequency.value=id==='classic'?830:id==='discreet'?440:620;
   gain.gain.setValueAtTime(0.0001,start);
   gain.gain.exponentialRampToValueAtTime(0.07,start+0.015);
   gain.gain.exponentialRampToValueAtTime(0.0001,start+0.25);
   osc.connect(gain).connect(ctx.destination);
   osc.onended=()=>{osc.disconnect();gain.disconnect();};
   osc.start(start);osc.stop(start+0.28);
   return true;
  }catch{return false;}
 }

 async close():Promise<void>{
  const ctx=this.context;this.context=null;
  if(ctx&&ctx.state!=='closed')try{await ctx.close();}catch{/* encerramento best-effort */}
 }
}
