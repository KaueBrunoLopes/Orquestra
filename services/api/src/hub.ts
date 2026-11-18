import type {Env,HubState} from './platform';

/** WebSocket Hibernation API: um Durable Object por restaurante.
 * A sessão é revalidada contra o D1 a cada distribuição; revogação/expiração nunca
 * deve permitir continuar recebendo eventos após a invalidação.
 */
export class RestaurantHub {
  constructor(private state:HubState,private env:Env){}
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
      const event=await request.text();let sent=0;
      for(const ws of this.state.getWebSockets()) {
        try{
          const attachment=(ws as WebSocket & {deserializeAttachment():{sessionId:string;restaurantId:string}}).deserializeAttachment();
          const session=await this.env.DB.prepare(`SELECT s.id FROM auth_sessions s
          JOIN restaurants r ON r.id=s.restaurant_id AND r.status='ACTIVE'
          WHERE s.id=? AND s.restaurant_id=? AND s.revoked_at IS NULL AND s.expires_at>?`)
            .bind(attachment.sessionId,attachment.restaurantId,new Date().toISOString()).first();
          if(!session){ws.close(1008,'Sessão expirada');continue;}
          ws.send(event);sent++;
        }catch{try{ws.close(1011,'Reconnect required');}catch{}}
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
