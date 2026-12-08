import type {Env,HubState} from './platform';
import {canStaffPerform,type StaffRole} from './verticeStaffSeats.ts';
import {effectivePermissionOverrides} from './verticeStaffAuth.ts';

/** Um Durable Object hibernável por restaurante.
 * A autorização é conferida no D1 a cada evento (sem cache que atrase revogações),
 * mas em uma única consulta para todos os sockets da transmissão.
 */
export class RestaurantHub {
  private state:HubState;
  private env:Env;
  constructor(state:HubState,env:Env){this.state=state;this.env=env;}
  async fetch(request:Request):Promise<Response> {
    const url=new URL(request.url);
    if(url.pathname==='/connect' && request.headers.get('upgrade')?.toLowerCase()==='websocket') {
      const sid=request.headers.get('x-session-id');
      const rid=request.headers.get('x-restaurant-id');
      if(!sid||!rid)return new Response('Unauthorized',{status:401});
      const pair=new (globalThis as unknown as {WebSocketPair:new()=>{0:WebSocket;1:WebSocket}}).WebSocketPair();
      this.state.acceptWebSocket(pair[1]);
      (pair[1] as WebSocket & {serializeAttachment(value:unknown):void}).serializeAttachment({sessionId:sid,restaurantId:rid,kind:request.headers.get('x-session-kind')==='staff'?'staff':'portal'});
      return new Response(null,{status:101,webSocket:pair[0]} as ResponseInit);
    }
    if((url.pathname==='/broadcast'||url.pathname==='/revalidate')&&request.method==='POST') {
      const revalidateOnly=url.pathname==='/revalidate';
      const event=await request.text();let parsed:Record<string,unknown>;
      try{parsed=JSON.parse(event) as Record<string,unknown>;}catch{return new Response('Invalid event',{status:400});}
      const restaurantId=parsed && typeof parsed==='object' ? parsed.restaurantId : undefined;
      if(typeof restaurantId!=='string'||!restaurantId)return new Response('Invalid restaurant',{status:400});
      const sockets=this.state.getWebSockets();
      if(!sockets.length)return Response.json({delivered:0});
      const validSockets:Array<{socket:WebSocket;sessionId:string;staff:boolean}>=[];
      for(const socket of sockets){
        try{
          const attachment=(socket as WebSocket & {deserializeAttachment():unknown}).deserializeAttachment() as Record<string,unknown>;
          if(!attachment||attachment.restaurantId!==restaurantId||typeof attachment.sessionId!=='string'){
            socket.close(1008,'Acesso inválido');continue;
          }
          validSockets.push({socket,sessionId:attachment.sessionId,staff:attachment.kind==='staff'});
        }catch{try{socket.close(1008,'Acesso inválido');}catch{}}
      }
      if(!validSockets.length)return Response.json({delivered:0});
      // Contas por restaurante suportam até 3 sessões, mas várias abas podem compartilhar uma sessão.
      const ids=[...new Set(validSockets.filter(s=>!s.staff).map(s=>s.sessionId))];
      const staffIds=[...new Set(validSockets.filter(s=>s.staff).map(s=>s.sessionId))];
      const placeholders=ids.map(()=>'?').join(',');
      const rows=ids.length?await this.env.DB.prepare(`SELECT s.id FROM auth_sessions s
        JOIN restaurants r ON r.id=s.restaurant_id AND r.status='ACTIVE'
        WHERE s.restaurant_id=? AND s.revoked_at IS NULL AND s.expires_at>?
          AND s.id IN (${placeholders})`)
        .bind(restaurantId,new Date().toISOString(),...ids).all<{id:string}>():{results:[]};
      const staffRows=staffIds.length?await this.env.DB.prepare(`SELECT s.id,m.role,s.mfa_verified_at,
       COALESCE((SELECT json_group_array(json_object('permission',permission,'allowed',allowed)) FROM vertice_role_grants WHERE restaurant_id=m.restaurant_id AND role=m.role),'[]') AS grants,
       COALESCE((SELECT json_group_array(json_object('permission',permission,'allowed',allowed)) FROM vertice_staff_overrides WHERE restaurant_id=m.restaurant_id AND staff_id=m.id),'[]') AS overrides
       FROM vertice_staff_sessions s JOIN vertice_staff_members m ON m.restaurant_id=s.restaurant_id AND m.id=s.staff_id AND m.status='ACTIVE'
       JOIN vertice_staff_devices d ON d.restaurant_id=s.restaurant_id AND d.id=s.device_id AND d.status='AUTHORIZED'
       JOIN restaurants r ON r.id=s.restaurant_id AND r.status='ACTIVE'
       JOIN vertice_restaurant_modules v ON v.restaurant_id=s.restaurant_id AND v.staff_enabled=1
       WHERE s.restaurant_id=? AND s.revoked_at IS NULL AND s.expires_at>? AND s.id IN (SELECT value FROM json_each(?))`)
       .bind(restaurantId,new Date().toISOString(),JSON.stringify(staffIds)).all<{id:string;role:StaffRole;mfa_verified_at:string|null;grants:string;overrides:string}>():{results:[]};
      const staffAllowed=new Set(staffRows.results.filter(row=>{
       const principal={role:row.role,active:true,deviceAuthorized:true,managerMfaVerified:!!row.mfa_verified_at,permissions:effectivePermissionOverrides(JSON.parse(row.grants),JSON.parse(row.overrides))};
       return canStaffPerform(principal,'VIEW_KDS')||canStaffPerform(principal,'VIEW_TABLES');
      }).map(row=>row.id));
      // Staff receives invalidation only, never legacy payload (customer data, financial or request details).
      const staffEvent=JSON.stringify({type:'sync.required',version:typeof parsed.version==='number'?parsed.version:0});
      const allowed=new Set(rows.results.map(row=>row.id));
      let sent=0;
      for(const {socket,sessionId,staff} of validSockets){
        try{
          if(!(staff?staffAllowed:allowed).has(sessionId)){socket.close(1008,'Sessão expirada');continue;}
          // Revalidação explícita após revogação: não transmite dados nem versão fictícia.
          if(!revalidateOnly){socket.send(staff?staffEvent:event);sent++;}
        }catch{try{socket.close(1011,'Reconnect required');}catch{}}
      }
      return Response.json({delivered:sent});
    }
    return new Response('Not found',{status:404});
  }
  webSocketMessage(ws:WebSocket,message:string|ArrayBuffer) {
    if(message==='ping')ws.send('pong');
  }
  webSocketError(ws:WebSocket){try{ws.close(1011,'connection error');}catch{}}
}

// Chamado apenas pelo Worker, após a mutação autorizada e confirmada no D1.
// Falha de transporte não desfaz a revogação: HTTP e broadcasts seguem revalidando no D1.
export async function revalidateRestaurantSockets(env:Env,restaurantId:string):Promise<void>{
 try{
  const room=env.ROOMS.get(env.ROOMS.idFromName(restaurantId));
  const response=await room.fetch('https://internal/revalidate',{method:'POST',body:JSON.stringify({restaurantId})});
  if(!response.ok)throw Error('revalidation unavailable');
 }catch{console.warn('WS revocation notification unavailable');}
}
