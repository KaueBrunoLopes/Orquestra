import type {Env,HubState} from './platform';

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
      (pair[1] as WebSocket & {serializeAttachment(value:unknown):void}).serializeAttachment({sessionId:sid,restaurantId:rid});
      return new Response(null,{status:101,webSocket:pair[0]} as ResponseInit);
    }
    if(url.pathname==='/broadcast'&&request.method==='POST') {
      const event=await request.text();let parsed:Record<string,unknown>;
      try{parsed=JSON.parse(event) as Record<string,unknown>;}catch{return new Response('Invalid event',{status:400});}
      const restaurantId=parsed && typeof parsed==='object' ? parsed.restaurantId : undefined;
      if(typeof restaurantId!=='string'||!restaurantId)return new Response('Invalid restaurant',{status:400});
      const sockets=this.state.getWebSockets();
      if(!sockets.length)return Response.json({delivered:0});
      const validSockets:Array<{socket:WebSocket;sessionId:string}>=[];
      for(const socket of sockets){
        try{
          const attachment=(socket as WebSocket & {deserializeAttachment():unknown}).deserializeAttachment() as Record<string,unknown>;
          if(!attachment||attachment.restaurantId!==restaurantId||typeof attachment.sessionId!=='string'){
            socket.close(1008,'Acesso inválido');continue;
          }
          validSockets.push({socket,sessionId:attachment.sessionId});
        }catch{try{socket.close(1008,'Acesso inválido');}catch{}}
      }
      if(!validSockets.length)return Response.json({delivered:0});
      // Contas por restaurante suportam até 3 sessões, mas várias abas podem compartilhar uma sessão.
      const ids=[...new Set(validSockets.map(s=>s.sessionId))];
      const placeholders=ids.map(()=>'?').join(',');
      const rows=await this.env.DB.prepare(`SELECT s.id FROM auth_sessions s
        JOIN restaurants r ON r.id=s.restaurant_id AND r.status='ACTIVE'
        WHERE s.restaurant_id=? AND s.revoked_at IS NULL AND s.expires_at>?
          AND s.id IN (${placeholders})`)
        .bind(restaurantId,new Date().toISOString(),...ids).all<{id:string}>();
      const allowed=new Set(rows.results.map(row=>row.id));
      let sent=0;
      for(const {socket,sessionId} of validSockets){
        try{
          if(!allowed.has(sessionId)){socket.close(1008,'Sessão expirada');continue;}
          socket.send(event);sent++;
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
