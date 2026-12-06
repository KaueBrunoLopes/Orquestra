/** Pesquisa de satisfação (E7, 06/12/2026): nota de 1 a 5 e até 3 marcadores fixos, sem texto livre nem identificação.
 * Nota 4 ou 5: "o que mais gostou"; nota 1 a 3: "o que pode melhorar". O link do Google não depende da nota. */
export const SATISFACTION_TAGS=['ATENDIMENTO','COMIDA','BEBIDAS','TEMPO','AMBIENTE','PRECO'] as const;
export type SatisfactionTag=typeof SATISFACTION_TAGS[number];
export function normalizeSatisfaction(body:Record<string,unknown>):{rating:number;tags:SatisfactionTag[]}|null{
 const rating=body.rating,tags=body.tags===undefined?[]:body.tags;
 if(!Number.isInteger(rating)||Number(rating)<1||Number(rating)>5)return null;
 if(!Array.isArray(tags)||tags.length>3||tags.some(t=>!SATISFACTION_TAGS.includes(t as SatisfactionTag))||new Set(tags).size!==tags.length)return null;
 return {rating:Number(rating),tags:tags as SatisfactionTag[]};
}
type Row=Record<string,unknown>;
export type SatisfactionSummary={count:number;average:number|null;distribution:number[];liked:Record<string,number>;improve:Record<string,number>};
export function summarizeSatisfaction(rows:Row[]):SatisfactionSummary{
 const distribution=[0,0,0,0,0],liked:Record<string,number>={},improve:Record<string,number>={};
 let total=0;
 for(const row of rows){
  const rating=Number(row.rating);if(!(rating>=1&&rating<=5))continue;
  distribution[rating-1]++;total+=rating;
  let tags:unknown=[];try{tags=JSON.parse(String(row.tags_json));}catch{tags=[];}
  if(Array.isArray(tags))for(const t of tags){if(!SATISFACTION_TAGS.includes(t as SatisfactionTag))continue;const bucket=rating>=4?liked:improve;bucket[t]=(bucket[t]??0)+1;}
 }
 const count=distribution.reduce((a,b)=>a+b,0);
 return {count,average:count?Math.round(total/count*10)/10:null,distribution,liked,improve};
}
