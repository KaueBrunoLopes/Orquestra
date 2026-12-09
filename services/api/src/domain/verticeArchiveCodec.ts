/** Versioned, bounded gzip container. No DB/R2 mutation. Financial data is
 * retained at source until a complete archive protocol and restore are proven. */
export const MAX_ARCHIVE_BYTES=2*1024*1024;
type Scalar=null|boolean|number|string;
export type ArchiveJson=Scalar|ArchiveJson[]|{[key:string]:ArchiveJson};
type Json=ArchiveJson;
type Envelope={version:1;restaurantId:string;period:string;records:Json[]};
export type ArchiveManifest={version:1;restaurantId:string;period:string;records:number;plainBytes:number;gzipBytes:number;plainSha256:string;gzipSha256:string};
function canonical(v:Json,depth=0):string{
 if(depth>32)throw Error('ARCHIVE_DEPTH');
 if(v===null||typeof v==='boolean'||typeof v==='string')return JSON.stringify(v);
 if(typeof v==='number'){if(!Number.isSafeInteger(v))throw Error('ARCHIVE_NUMBER');return JSON.stringify(v);}
 if(Array.isArray(v))return '['+v.map(x=>canonical(x,depth+1)).join(',')+']';
 if(!v||typeof v!=='object'||Object.getPrototypeOf(v)!==Object.prototype)throw Error('ARCHIVE_TYPE');
 return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k],depth+1)).join(',')+'}';
}
async function sha(bytes:Uint8Array){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes))),x=>x.toString(16).padStart(2,'0')).join('');}
async function transform(bytes:Uint8Array,kind:'compress'|'decompress'){
 const stream=new Blob([new Uint8Array(bytes)]).stream().pipeThrough(kind==='compress'?new CompressionStream('gzip'):new DecompressionStream('gzip'));
 const reader=stream.getReader(),chunks:Uint8Array[]=[];let total=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_ARCHIVE_BYTES+65536)throw Error('ARCHIVE_LIMIT');chunks.push(value);}}
 catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
 const out=new Uint8Array(total);let offset=0;for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.byteLength;}return out;
}
function validateEnvelope(v:Envelope){if(v.version!==1||!/^rst_[A-Za-z0-9_-]{1,100}$/.test(v.restaurantId)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(v.period)||!Array.isArray(v.records)||v.records.length<1||v.records.length>500)throw Error('ARCHIVE_INVALID');}
export async function packArchive(envelope:Envelope){
 validateEnvelope(envelope);
 const plain=new TextEncoder().encode(canonical(envelope as unknown as Json));
 if(plain.length>MAX_ARCHIVE_BYTES)throw Error('ARCHIVE_LIMIT');
 const gzip=await transform(plain,'compress');
 const manifest:ArchiveManifest={version:1,restaurantId:envelope.restaurantId,period:envelope.period,records:envelope.records.length,plainBytes:plain.length,gzipBytes:gzip.length,plainSha256:await sha(plain),gzipSha256:await sha(gzip)};
 return {gzip,manifest};
}
export async function unpackArchive(gzip:Uint8Array,manifest:ArchiveManifest,restaurantId:string){
 if(manifest.version!==1||manifest.restaurantId!==restaurantId||manifest.gzipBytes!==gzip.length||gzip.length>MAX_ARCHIVE_BYTES+65536||manifest.plainBytes>MAX_ARCHIVE_BYTES||await sha(gzip)!==manifest.gzipSha256)throw Error('ARCHIVE_VERIFY');
 const plain=await transform(gzip,'decompress');
 if(plain.length!==manifest.plainBytes||await sha(plain)!==manifest.plainSha256)throw Error('ARCHIVE_VERIFY');
 const raw=new TextDecoder('utf-8',{fatal:true}).decode(plain),value=JSON.parse(raw) as Envelope;
 validateEnvelope(value);
 if(value.restaurantId!==restaurantId||value.period!==manifest.period||value.records.length!==manifest.records||canonical(value as unknown as Json)!==raw)throw Error('ARCHIVE_VERIFY');
 return value;
}
