/** Leitura de JSON com teto real por bytes, inclusive sem Content-Length.
 * Não acumula ou decodifica corpo acima do limite: rejeita cedo com 413.
 * Só aceita objeto JSON (contrato dos endpoints de escrita).
 */
export class BodyReadError extends Error{
 readonly status:400|413;
 readonly code:'INVALID_JSON'|'PAYLOAD_TOO_LARGE';
 constructor(status:400|413,code:'INVALID_JSON'|'PAYLOAD_TOO_LARGE'){
  super(code);
  this.status=status;
  this.code=code;
 }
}

export async function parseBoundedJson(request:Request,maxBytes=8192):Promise<Record<string,unknown>>{
 const declared=request.headers.get('content-length');
 if(declared!==null){
  const size=Number(declared);
  if(Number.isFinite(size)&&size>maxBytes)throw new BodyReadError(413,'PAYLOAD_TOO_LARGE');
 }
 if(!request.body)throw new BodyReadError(400,'INVALID_JSON');
 const reader=request.body.getReader();
 const chunks:Uint8Array[]=[];
 let size=0;
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>maxBytes){
    await reader.cancel().catch(()=>{});
    throw new BodyReadError(413,'PAYLOAD_TOO_LARGE');
   }
   chunks.push(value);
  }
 }catch(error){
  if(error instanceof BodyReadError)throw error;
  throw new BodyReadError(400,'INVALID_JSON');
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);
 let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 try{
  const value:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('JSON body must be an object');
  return value as Record<string,unknown>;
 }catch{throw new BodyReadError(400,'INVALID_JSON');}
}
