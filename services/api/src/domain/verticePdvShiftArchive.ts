/** Closed cash shift archive: immutable origin, bounded reads and verified private objects.
 * Never copy PINs, cookies, idempotency keys or fingerprints. No source removal. */
import type {Database,PdvArchiveBucket} from '../platform';
import {packArchive,unpackArchive,MAX_ARCHIVE_BYTES,type ArchiveJson,type ArchiveManifest} from './verticeArchiveCodec';
type Head={type:'shift';id:string;revision:number;operatorId:string;registerLabel:string;openedAt:string;closedAt:string;openingCents:number;cashReceivedCents:number;supplyCents:number;withdrawalCents:number;expectedCents:number;countedCents:number;closeReason:string};
type Movement={type:'movement';id:string;kind:'SUPPLY'|'WITHDRAWAL';amountCents:number;occurredAt:string;reason:string;actorId:string};
type Receipt={type:'receipt';id:string;checkId:string;kind:'PAYMENT'|'PAYMENT_REVERSAL';method:string;netCents:number;occurredAt:string;relatedEntryId:string|null;actorId:string};
type Detail={head:Head;movements:Movement[];receipts:Receipt[]};
const maxRows=499;
const shiftIdRx=/^vsh_[A-Za-z0-9_-]{1,100}$/;
const validInt=(v:unknown):v is number=>Number.isSafeInteger(v);
const validTime=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v));
function validate(records:unknown[],id:string):Detail{
 const [head,...rest]=records as [Head,...(Movement|Receipt)[]];
 if(!head||head.type!=='shift'||head.id!==id||!shiftIdRx.test(id)||!validTime(head.openedAt)||!validTime(head.closedAt)||head.openedAt>head.closedAt||
 ![head.revision,head.openingCents,head.cashReceivedCents,head.supplyCents,head.withdrawalCents,head.expectedCents,head.countedCents].every(validInt)||head.revision<1)throw Error('SHIFT_ARCHIVE_INVALID');
 const movements:Movement[]=[],receipts:Receipt[]=[];const seen=new Set<string>();
 for(const r of rest){if(!r||typeof r.id!=='string'||seen.has(r.id)||!validTime(r.occurredAt))throw Error('SHIFT_ARCHIVE_INVALID');seen.add(r.id);
 if(r.type==='movement'&&['SUPPLY','WITHDRAWAL'].includes(r.kind)&&validInt(r.amountCents)&&r.amountCents>0)movements.push(r);
 else if(r.type==='receipt'&&['PAYMENT','PAYMENT_REVERSAL'].includes(r.kind)&&['CASH','PIX','CARD','OTHER'].includes(r.method)&&validInt(r.netCents)&&(r.kind==='PAYMENT'?r.netCents>0:r.netCents<0))receipts.push(r);
 else throw Error('SHIFT_ARCHIVE_INVALID');}
 const supply=movements.filter(m=>m.kind==='SUPPLY').reduce((n,m)=>n+m.amountCents,0),withdrawal=movements.filter(m=>m.kind==='WITHDRAWAL').reduce((n,m)=>n+m.amountCents,0);
 const cash=receipts.filter(r=>r.method==='CASH').reduce((n,r)=>n+r.netCents,0);
 if(supply!==head.supplyCents||withdrawal!==head.withdrawalCents||cash!==head.cashReceivedCents||head.openingCents+cash+supply-withdrawal!==head.expectedCents)throw Error('SHIFT_ARCHIVE_RECONCILIATION');
 return {head,movements,receipts};
}
async function closedShiftHead(db:Database,rid:string,id:string){
 return db.prepare(`SELECT 'shift' AS type,id,revision,operator_staff_id AS operatorId,register_label AS registerLabel,opened_at AS openedAt,closed_at AS closedAt,
 opening_cents AS openingCents,cash_received_cents AS cashReceivedCents,supply_cents AS supplyCents,withdrawal_cents AS withdrawalCents,
 expected_cash_cents AS expectedCents,counted_cents AS countedCents,close_reason AS closeReason
 FROM vertice_cash_shift_totals WHERE restaurant_id=? AND id=? AND closed_at IS NOT NULL`).bind(rid,id).first<Head>();
}
async function liveDetail(db:Database,rid:string,id:string){
 const head=await closedShiftHead(db,rid,id);if(!head)return null;
 const moves=await db.prepare(`SELECT 'movement' AS type,id,kind,amount_cents AS amountCents,occurred_at AS occurredAt,reason,actor_staff_id AS actorId
 FROM vertice_cash_movements WHERE restaurant_id=? AND shift_id=? ORDER BY occurred_at,id LIMIT 500`).bind(rid,id).all<Movement>();
 const payments=await db.prepare(`SELECT 'receipt' AS type,x.entry_id AS id,e.check_id AS checkId,x.kind,x.method,x.net_cents AS netCents,e.occurred_at AS occurredAt,e.related_entry_id AS relatedEntryId,e.actor_staff_id AS actorId
 FROM vertice_cash_receipt_effects x JOIN vertice_financial_entries e ON e.restaurant_id=x.restaurant_id AND e.id=x.entry_id
 WHERE x.restaurant_id=? AND x.shift_id=? ORDER BY e.occurred_at,e.id LIMIT 500`).bind(rid,id).all<Receipt>();
 if(moves.results.length+payments.results.length>maxRows)return {tooLarge:true as const,head};
 // SQLite/D1 may return rows with null prototypes. Copy only the selected fields into plain records.
 return {tooLarge:false as const,...validate([{...head},...moves.results.map(r=>({...r})),...payments.results.map(r=>({...r}))],id)};
}
function records(d:Detail){return [d.head,...d.movements,...d.receipts] as unknown as ArchiveJson[];}
const keyFor=(rid:string,id:string,m:ArchiveManifest)=>'pdv/shifts/v1/'+rid+'/'+m.period+'/'+id+'/'+m.gzipSha256+'.json.gz';
async function restore(bucket:PdvArchiveBucket,rid:string,id:string,key:string,m:ArchiveManifest){
 if(key!==keyFor(rid,id,m))throw Error('SHIFT_ARCHIVE_KEY');
 const o=await bucket.get(key);if(!o||o.size!==m.gzipBytes||o.size>MAX_ARCHIVE_BYTES+65536)throw Error('SHIFT_ARCHIVE_MISSING');
 const envelope=await unpackArchive(new Uint8Array(await o.arrayBuffer()),m,rid);return validate(envelope.records,id);
}
export async function archiveOldShift(db:Database,bucket:PdvArchiveBucket,at:string){
 const cutoff=new Date(Date.parse(at)-90*86400000).toISOString();
 const c=await db.prepare(`SELECT s.restaurant_id AS rid,s.id,s.revision,s.closed_at AS closedAt
 FROM vertice_cash_shifts s WHERE s.closed_at<? AND NOT EXISTS(SELECT 1 FROM vertice_pdv_shift_archives a WHERE a.restaurant_id=s.restaurant_id AND a.shift_id=s.id)
 AND NOT EXISTS(SELECT 1 FROM vertice_pdv_shift_archive_retry r WHERE r.restaurant_id=s.restaurant_id AND r.shift_id=s.id AND r.retry_after>?)
 ORDER BY s.closed_at,s.restaurant_id,s.id LIMIT 1`).bind(cutoff,at).first<{rid:string;id:string;revision:number;closedAt:string}>();
 if(!c)return {published:0};
 const defer=async(reason:'ARCHIVE_LIMIT'|'SOURCE_CHANGED')=>{await db.prepare(`INSERT INTO vertice_pdv_shift_archive_retry(restaurant_id,shift_id,retry_after,reason) VALUES(?,?,?,?)
 ON CONFLICT(restaurant_id,shift_id) DO UPDATE SET retry_after=excluded.retry_after,reason=excluded.reason`).bind(c.rid,c.id,new Date(Date.parse(at)+7*86400000).toISOString(),reason).run();return {published:0};};
 const d=await liveDetail(db,c.rid,c.id);
 if(!d||d.head.revision!==c.revision||d.head.closedAt!==c.closedAt)return defer('SOURCE_CHANGED');
 if(d.tooLarge)return defer('ARCHIVE_LIMIT');
 const source=records(d);
 if(new TextEncoder().encode(JSON.stringify(source)).length>MAX_ARCHIVE_BYTES-8192)return defer('ARCHIVE_LIMIT');
 const packed=await packArchive({version:1,restaurantId:c.rid,period:c.closedAt.slice(0,7),records:source});
 const m=packed.manifest,key=keyFor(c.rid,c.id,m);
 await bucket.put(key,packed.gzip,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/gzip'}});
 const restored=await restore(bucket,c.rid,c.id,key,m);
 if(restored.head.revision!==c.revision||restored.head.closedAt!==c.closedAt||restored.movements.length!==d.movements.length||restored.receipts.length!==d.receipts.length)throw Error('SHIFT_ARCHIVE_RECONCILIATION');
 const again=await liveDetail(db,c.rid,c.id);
 if(!again||again.tooLarge||JSON.stringify(records(again))!==JSON.stringify(source))return defer('SOURCE_CHANGED');
 const result=await db.prepare(`INSERT INTO vertice_pdv_shift_archives(restaurant_id,shift_id,object_key,manifest_json,shift_revision,closed_at,record_count,plain_bytes,gzip_bytes,verified_at)
 SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM vertice_cash_shifts WHERE restaurant_id=? AND id=? AND revision=? AND closed_at=?)
 ON CONFLICT(restaurant_id,shift_id) DO NOTHING`).bind(c.rid,c.id,key,JSON.stringify(m),c.revision,c.closedAt,m.records,m.plainBytes,m.gzipBytes,at,c.rid,c.id,c.revision,c.closedAt).run();
 return {published:Number(result.meta?.changes??0),plainBytes:m.plainBytes,gzipBytes:m.gzipBytes};
}
/** Same-tenant authorization is resolved by the caller. Operator restriction is
 * checked before R2 reads; a manager with CONFIGURE_OPERATION can view other shifts. */
export async function closedShiftDetail(db:Database,bucket:PdvArchiveBucket|undefined,rid:string,id:string,actorId:string,manager:boolean){
 if(!shiftIdRx.test(id))return null;
 const head=await closedShiftHead(db,rid,id);
 if(!head||(!manager&&head.operatorId!==actorId))return null;
 if(bucket){
  const row=await db.prepare('SELECT object_key AS key,manifest_json AS manifest,shift_revision AS revision,closed_at AS closedAt,record_count AS count FROM vertice_pdv_shift_archives WHERE restaurant_id=? AND shift_id=?').bind(rid,id).first<any>();
  if(row){if(row.revision!==head.revision||row.closedAt!==head.closedAt)throw Error('SHIFT_ARCHIVE_INDEX');const d=await restore(bucket,rid,id,row.key,JSON.parse(row.manifest));
   if(d.head.revision!==head.revision||d.head.closedAt!==head.closedAt||d.head.expectedCents!==head.expectedCents||d.head.countedCents!==head.countedCents||1+d.movements.length+d.receipts.length!==row.count)throw Error('SHIFT_ARCHIVE_RECONCILIATION');
   return {...d,archived:true,tooLarge:false};}
 }
 const d=await liveDetail(db,rid,id);return d?{...d,archived:false}:null;
}
