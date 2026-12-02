import type {Database} from '../platform';
import {normalizeLabel} from '../verticeStaffAuth';
import {isProductId} from '../verticeCatalog';
export type Stage={label:string;state:'RECEIVED'|'IN_PREPARATION'|'READY'};
export type KitchenConfig={mode:'CENTRAL'|'SECTORS';flow:Stage[];stations:{id:string;name:string;flow:Stage[]}[];assignments:Record<string,string>};
export const DEFAULT_FLOW:Stage[]=[{label:'Recebido',state:'RECEIVED'},{label:'Em preparo',state:'IN_PREPARATION'},{label:'Pronto',state:'READY'}];
export const DEFAULT_KITCHEN:KitchenConfig={mode:'CENTRAL',flow:DEFAULT_FLOW,stations:[],assignments:{}};
function record(x:unknown):x is Record<string,unknown>{return !!x&&typeof x==='object'&&!Array.isArray(x);}
function normalizeFlow(raw:unknown):Stage[]|null{
 if(!Array.isArray(raw)||raw.length<3||raw.length>12)return null;
 const out:Stage[]=[];
 for(let i=0;i<raw.length;i++){
  const s=raw[i],state=i===0?'RECEIVED':i===raw.length-1?'READY':'IN_PREPARATION';
  if(!record(s)||s.state!==state||Object.keys(s).some(k=>!['label','state'].includes(k)))return null;
  const label=normalizeLabel(s.label,2,60);if(!label)return null;
  out.push({label,state});
 }
 return out;
}
export function normalizeKitchen(raw:unknown):KitchenConfig|null{
 if(!record(raw)||!['CENTRAL','SECTORS'].includes(String(raw.mode))||
 Object.keys(raw).some(k=>!['mode','flow','stations','assignments'].includes(k)))return null;
 const flow=normalizeFlow(raw.flow);
 if(!flow||!Array.isArray(raw.stations)||raw.stations.length>20||!record(raw.assignments)||Object.keys(raw.assignments).length>750)return null;
 const stations:KitchenConfig['stations']=[],ids=new Set<string>();
 for(const s of raw.stations){
  if(!record(s)||Object.keys(s).some(k=>!['id','name','flow'].includes(k))||typeof s.id!=='string'||!/^vks_[a-f0-9-]{16,64}$/.test(s.id)||ids.has(s.id))return null;
  const name=normalizeLabel(s.name,2,80),f=normalizeFlow(s.flow);if(!name||!f)return null;
  ids.add(s.id);stations.push({id:s.id,name,flow:f});
 }
 if(raw.mode==='SECTORS'&&!stations.length)return null;
 const assignments:Record<string,string>={};
 for(const [id,station] of Object.entries(raw.assignments)){
  if(!isProductId(id)||typeof station!=='string'||!ids.has(station))return null;
  assignments[id]=station;
 }
 return {mode:raw.mode as KitchenConfig['mode'],flow,stations,assignments};
}
export async function currentKitchen(db:Database,rid:string){
 const row=await db.prepare('SELECT revision,config_json FROM vertice_kds_configs WHERE restaurant_id=? ORDER BY revision DESC LIMIT 1').bind(rid).first<{revision:number;config_json:string}>();
 if(!row)return {revision:0,config:DEFAULT_KITCHEN};
 const config=normalizeKitchen(JSON.parse(row.config_json));
 if(!config)throw Error('VERTICE_KDS_CONFIG_CORRUPT');
 return {revision:row.revision,config};
}
export function routeProduct(config:KitchenConfig,productId:string){
 const station=config.mode==='SECTORS'?config.stations.find(s=>s.id===config.assignments[productId]):undefined;
 return {stationId:station?.id??null,stationName:station?.name??'Fila central',productionFlow:station?.flow??config.flow};
}
