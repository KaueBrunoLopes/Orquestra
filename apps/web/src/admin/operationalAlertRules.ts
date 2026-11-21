/** ORQUESTRA 4.2-C — regras puras, sem dependência de notificações ou navegador.
 * Alertas são derivados do diagnóstico autenticado 4.2-A. Não carregam dados
 * de restaurante, tag, cliente, sessão, payload ou credenciais.
 */
export type AlertSeverity='critical'|'warning';
export type OperationalAlert={
 id:'api-unavailable'|'d1-unavailable'|'tenant-links-mismatch'|'maintenance-failed'|
    'maintenance-overdue'|'outbox-stalled';
 severity:AlertSeverity;
 title:string;
 action:string;
};
export type OperationalStatus={
 database:'ok'|'error';
 tenantLinks:'ok'|'mismatch'|'unknown';
 operations?:{
  maintenance:{state:'ok'|'warning'|'unknown';reason:string};
  outbox:{state:'ok'|'warning'|'unknown';reason:string;pending:number|null};
 };
};

/** O estado "não observado" é inconclusivo, não se anuncia pane como fato. */
export function operationalAlerts(
 data:OperationalStatus|null,error:string
):OperationalAlert[]{
 if(error)return [{
  id:'api-unavailable',severity:'critical',title:'Diagnóstico indisponível',
  action:'A API não respondeu à verificação autenticada. Confira a conexão e o Worker no painel Cloudflare.'
 }];
 if(!data)return [];
 const result:OperationalAlert[]=[];
 if(data.database==='error')result.push({
  id:'d1-unavailable',severity:'critical',title:'Banco D1 indisponível',
  action:'A consulta de verificação falhou. Confira o D1 e os logs da Cloudflare; evite alterações até esclarecer a falha.'
 });
 if(data.tenantLinks==='mismatch')result.push({
  id:'tenant-links-mismatch',severity:'critical',title:'Divergência entre restaurantes',
  action:'Há um vínculo inconsistente no banco. Suspenda novas implantações e investigue os dados envolvidos sem apagá-los.'
 });
 const maintenance=data.operations?.maintenance;
 if(maintenance?.state==='warning'){
  if(maintenance.reason==='failed')result.push({
   id:'maintenance-failed',severity:'warning',title:'Cron de manutenção falhou',
   action:'Confira Cron Events da Cloudflare e a última execução; a limpeza automática pode estar interrompida.'
  });
  else if(maintenance.reason==='overdue')result.push({
   id:'maintenance-overdue',severity:'warning',title:'Cron atrasado',
   action:'Não há execução bem-sucedida recente. Confira Cron Events, limites de CPU e o D1.'
  });
 }
 const queue=data.operations?.outbox;
 if(queue?.state==='warning'&&queue.reason==='stalled')result.push({
  id:'outbox-stalled',severity:'warning',title:'Fila de eventos atrasada',
  action:'Há eventos pendentes por muito tempo, muitas tentativas ou acúmulo. Confira Worker, Durable Objects e D1; não exclua a fila.'
 });
 // Stable severity-first ordering, so changes to counters do not spam alerts.
 return result.sort((a,b)=>
  (a.severity===b.severity?0:a.severity==='critical'?-1:1)
 );
}

/** Browser notifications only for meaningful, newly active alerts.
 * Ids intentionally carry no personal data; successful checks re-arm resolved ids.
 */
export function newlyActiveAlertIds(
 visible:OperationalAlert[],
 alreadyNotified:ReadonlySet<string>
):string[]{
 return visible.filter(a=>!alreadyNotified.has(a.id)).map(a=>a.id);
}
