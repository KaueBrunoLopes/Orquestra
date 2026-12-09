import type {Database,PdvArchiveBucket} from '../platform';
import {readBillDocument} from './verticeBillDocument';
import {packArchive,unpackArchive,MAX_ARCHIVE_BYTES,type ArchiveManifest,type ArchiveJson} from './verticeArchiveCodec';
type Candidate={restaurantId:string;id:string;revision:number;closedAt:string;period:string};
type RecordDoc={id:string;revision:number;closedAt:string;grossCents:number;adjustmentsCents:number;serviceFeeCents:number;paidCents:number;balanceCents:number;items:unknown[];payments:unknown[];kind:string;generatedAt:string;adjustmentStale:number};
type Totals={grossCents:number;adjustmentsCents:number;serviceFeeCents:number;paidCents:number};
const ids=/^vck_[a-f0-9-]{16,64}$/;
function validateRecord(x:unknown):RecordDoc{
 const d=x as RecordDoc;
 if(!d||!ids.test(d.id)||!Number.isSafeInteger(d.revision)||d.revision<0||typeof d.closedAt!=='string'||!Number.isFinite(Date.parse(d.closedAt))||d.kind!=='receipt'||d.balanceCents!==0||d.adjustmentStale||!Array.isArray(d.items)||!Array.isArray(d.payments)||![d.grossCents,d.adjustmentsCents,d.serviceFeeCents,d.paidCents].every(Number.isSafeInteger)||d.grossCents-d.adjustmentsCents+d.serviceFeeCents!==d.paidCents)throw Error('ARCHIVE_RECORD_INVALID');
 return d;
}
function total(records:RecordDoc[]):Totals{
 return records.reduce((a,r)=>({grossCents:a.grossCents+r.grossCents,adjustmentsCents:a.adjustmentsCents+r.adjustmentsCents,serviceFeeCents:a.serviceFeeCents+r.serviceFeeCents,paidCents:a.paidCents+r.paidCents}),{grossCents:0,adjustmentsCents:0,serviceFeeCents:0,paidCents:0});
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const eligible=`c.closed_at IS NOT NULL AND c.closed_at<? AND s.closed_at IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM vertice_manager_releases mr WHERE mr.restaurant_id=c.restaurant_id AND mr.check_id=c.id)
 AND NOT EXISTS(SELECT 1 FROM vertice_pdv_archive_checks a WHERE a.restaurant_id=c.restaurant_id AND a.check_id=c.id)
 AND NOT EXISTS(SELECT 1 FROM vertice_pdv_archive_retry r WHERE r.restaurant_id=c.restaurant_id AND r.check_id=c.id AND r.retry_after>?)
 AND NOT EXISTS(SELECT 1 FROM vertice_cash_receipts l JOIN vertice_cash_shifts sh ON sh.restaurant_id=l.restaurant_id AND sh.id=l.shift_id
 JOIN vertice_financial_entries e ON e.restaurant_id=l.restaurant_id AND e.id=l.entry_id WHERE e.restaurant_id=c.restaurant_id AND e.check_id=c.id AND sh.closed_at IS NULL)`;
async function defer(db:Database,rid:string,id:string,at:string,reason:'DOCUMENT_TOO_LARGE'|'ARCHIVE_LIMIT'|'SOURCE_CHANGED'){
 const retry=new Date(Date.parse(at)+7*86400000).toISOString();
 await db.prepare(`INSERT INTO vertice_pdv_archive_retry(restaurant_id,check_id,retry_after,reason) VALUES(?,?,?,?)
 ON CONFLICT(restaurant_id,check_id) DO UPDATE SET retry_after=excluded.retry_after,reason=excluded.reason`).bind(rid,id,retry,reason).run();
}
async function snapshot(db:Database,c:Candidate){
 const r=await readBillDocument(db,c.restaurantId,c.id,'receipt',c.closedAt,false,true);
 if(!r.ok)return null;
 const d=validateRecord(r.document);
 if(d.revision!==c.revision||d.closedAt!==c.closedAt)return null;
 return d;
}
async function verifiedObject(bucket:PdvArchiveBucket,key:string,manifest:ArchiveManifest,rid:string){
 if(key!=='pdv/v1/'+rid+'/'+manifest.period+'/'+manifest.gzipSha256+'.json.gz')throw Error('ARCHIVE_KEY');
 const object=await bucket.get(key);
 if(!object||object.size!==manifest.gzipBytes||object.size>MAX_ARCHIVE_BYTES+65536)throw Error('ARCHIVE_MISSING');
 const envelope=await unpackArchive(new Uint8Array(await object.arrayBuffer()),manifest,rid);
 const records=envelope.records.map(validateRecord);
 if(new Set(records.map(r=>r.id)).size!==records.length)throw Error('ARCHIVE_DUPLICATE');
 return records;
}
/** One bounded tenant/month batch per maintenance run. Never deletes source rows.
 * Object written with If-None-Match; manifest published only after verification. */
export async function archiveOldSales(db:Database,bucket:PdvArchiveBucket,at:string){
 const cutoff=new Date(Date.parse(at)-90*86400000).toISOString();
 const first=await db.prepare(`SELECT c.restaurant_id AS restaurantId,c.id,c.revision,c.closed_at AS closedAt,substr(c.closed_at,1,7) AS period
 FROM vertice_checks c JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
 WHERE ${eligible} ORDER BY c.closed_at,c.restaurant_id,c.id LIMIT 1`).bind(cutoff,at).first<Candidate>();
 if(!first)return {published:0};
 const candidates=await db.prepare(`SELECT c.restaurant_id AS restaurantId,c.id,c.revision,c.closed_at AS closedAt,substr(c.closed_at,1,7) AS period
 FROM vertice_checks c JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
 WHERE c.restaurant_id=? AND substr(c.closed_at,1,7)=? AND ${eligible}
 ORDER BY c.closed_at,c.id LIMIT 6`).bind(first.restaurantId,first.period,cutoff,at).all<Candidate>();
 const records:RecordDoc[]=[],sources:Candidate[]=[];let size=0;
 for(const c of candidates.results){
  const d=await snapshot(db,c);
  if(!d){await defer(db,c.restaurantId,c.id,at,'SOURCE_CHANGED');continue;}
  const bytes=new TextEncoder().encode(JSON.stringify(d)).length;
  if(bytes>MAX_ARCHIVE_BYTES-8192){await defer(db,c.restaurantId,c.id,at,'ARCHIVE_LIMIT');continue;}
  if(size+bytes>MAX_ARCHIVE_BYTES-8192)break;
  size+=bytes;records.push(d);sources.push(c);
 }
 if(!records.length)return {published:0};
 const rid=first.restaurantId,period=first.period;
 const packed=await packArchive({version:1,restaurantId:rid,period,records:records as unknown as ArchiveJson[]});
 const m=packed.manifest,key='pdv/v1/'+rid+'/'+period+'/'+m.gzipSha256+'.json.gz';
 await bucket.put(key,packed.gzip,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/gzip'}});
 const restored=await verifiedObject(bucket,key,m,rid);
 // Compare canonical bytes through unpack's hashes, plus independent totals and IDs.
 const expected=total(records),actual=total(restored);
 if(!same(expected,actual)||restored.some((r,i)=>r.id!==records[i].id||r.revision!==records[i].revision||r.closedAt!==records[i].closedAt))throw Error('ARCHIVE_RECONCILIATION');
 for(let i=0;i<sources.length;i++){
  const live=await snapshot(db,sources[i]);if(!live||!same(live,records[i])){await defer(db,rid,sources[i].id,at,'SOURCE_CHANGED');return {published:0};}
 }
 const manifestJson=JSON.stringify(m);
 const index=JSON.stringify(sources.map((c,i)=>({id:c.id,revision:c.revision,closedAt:c.closedAt,index:i})));
 const result=await db.batch([
 db.prepare(`INSERT INTO vertice_pdv_archives(restaurant_id,object_key,period,manifest_json,record_count,plain_bytes,gzip_bytes,gross_cents,adjustments_cents,service_fee_cents,paid_cents,verified_at)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM vertice_pdv_archives WHERE restaurant_id=? AND object_key=?)
 AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM vertice_checks c JOIN table_sessions s ON s.restaurant_id=c.restaurant_id AND s.id=c.table_session_id
 WHERE c.restaurant_id=? AND c.id=json_extract(j.value,'$.id') AND c.revision=json_extract(j.value,'$.revision') AND c.closed_at=json_extract(j.value,'$.closedAt') AND ${eligible}))`).bind(rid,key,period,manifestJson,records.length,m.plainBytes,m.gzipBytes,expected.grossCents,expected.adjustmentsCents,expected.serviceFeeCents,expected.paidCents,at,rid,key,index,rid,cutoff,at),
 db.prepare(`INSERT INTO vertice_pdv_archive_checks(restaurant_id,check_id,object_key,record_index,check_revision,closed_at)
 SELECT ?,json_extract(j.value,'$.id'),?,json_extract(j.value,'$.index'),json_extract(j.value,'$.revision'),json_extract(j.value,'$.closedAt') FROM json_each(?) j
 WHERE EXISTS(SELECT 1 FROM vertice_pdv_archives WHERE restaurant_id=? AND object_key=? AND manifest_json=? AND verified_at=?)
 ON CONFLICT(restaurant_id,check_id) DO NOTHING`).bind(rid,key,index,rid,key,manifestJson,at)
 ]);
 return {published:Number(result[0]?.meta?.changes??0)===1?records.length:0,plainBytes:m.plainBytes,gzipBytes:m.gzipBytes};
}
export async function archivedReceipt(db:Database,bucket:PdvArchiveBucket,rid:string,checkId:string,at:string){
 const row=await db.prepare(`SELECT i.object_key AS objectKey,i.record_index AS recordIndex,i.check_revision AS revision,i.closed_at AS closedAt,a.manifest_json AS manifestJson,a.gross_cents AS grossCents,a.adjustments_cents AS adjustmentsCents,a.service_fee_cents AS serviceFeeCents,a.paid_cents AS paidCents,a.record_count AS count
 FROM vertice_pdv_archive_checks i JOIN vertice_pdv_archives a ON a.restaurant_id=i.restaurant_id AND a.object_key=i.object_key
 JOIN vertice_checks c ON c.restaurant_id=i.restaurant_id AND c.id=i.check_id AND c.revision=i.check_revision AND c.closed_at=i.closed_at
 WHERE i.restaurant_id=? AND i.check_id=?`).bind(rid,checkId).first<any>();
 if(!row)return null;
 const manifest=JSON.parse(row.manifestJson) as ArchiveManifest,records=await verifiedObject(bucket,row.objectKey,manifest,rid),totals=total(records);
 if(records.length!==row.count||!same(totals,{grossCents:row.grossCents,adjustmentsCents:row.adjustmentsCents,serviceFeeCents:row.serviceFeeCents,paidCents:row.paidCents}))throw Error('ARCHIVE_RECONCILIATION');
 const record=records[row.recordIndex];
 if(!record||record.id!==checkId||record.revision!==row.revision||record.closedAt!==row.closedAt)throw Error('ARCHIVE_INDEX');
 if(!record.payments.length)return {ok:false as const,error:'NOT_FOUND'};
 return {ok:true as const,document:{...record,generatedAt:at}};
}
