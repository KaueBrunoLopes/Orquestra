export interface Prepared {
  bind(...values:unknown[]):Prepared;
  first<T=Record<string,unknown>>():Promise<T|null>;
  all<T=Record<string,unknown>>():Promise<{results:T[]}>;
  run():Promise<{meta?:{changes?:number}}>
}
export interface Database {
 prepare(query:string):Prepared;
 batch(queries:Prepared[]):Promise<Array<{meta?:{changes?:number}}>>;
}
export interface RoomStub {fetch(input:string|Request, init?:RequestInit):Promise<Response>}
export interface RoomsNamespace {idFromName(name:string):unknown;get(id:unknown):RoomStub}
export interface RateLimiter {limit(input:{key:string}):Promise<{success:boolean}>}
/** Private R2 binding. No public endpoint or signing credentials. */
export interface PdvArchiveBucket {
 get(key:string):Promise<{size:number;arrayBuffer():Promise<ArrayBuffer>}|null>;
 put(key:string,value:Uint8Array,options:{onlyIf:{etagDoesNotMatch:string};httpMetadata:{contentType:string}}):Promise<unknown>;
}
export interface Env {
 PDV_ARCHIVE?:PdvArchiveBucket;
 PDV_ARCHIVE_ENABLED?:string;
 DB:Database;
 ROOMS:RoomsNamespace;
 TAG_OPEN_LIMIT?:RateLimiter;
 CLIENT_REQUEST_LIMIT?:RateLimiter;
 APP_ORIGIN:string;
 ENVIRONMENT:string;
 ADMIN_ENCRYPTION_KEY?:string;
 /** 3.9: chave base64url 32 bytes para cifrar nome/telefone de clientes; nunca em vars públicas. */
 CUSTOMER_DATA_KEY?:string;
 /** 3.9-D: habilitação explícita após aceite jurídico; ausência é false. */
 CUSTOMER_IDENTITY_LEGAL_APPROVED?:string;
 /** Segredo opcional Analytics:Read; configurado apenas no Worker de homologação. */
 CF_ANALYTICS_READ_TOKEN?:string;
 CF_ANALYTICS_ACCOUNT_ID?:string;
 PUBLIC_TAG_ORIGIN?:string;
 /** Vértice P2: pepper do KDF de PIN da equipe (>=32 caracteres). Segredo do Worker; ausência bloqueia login/cadastro (503). */
 STAFF_PIN_PEPPER?:string;
 /** Chave AES-GCM exclusiva do MFA staff, 32 bytes base64url. Nunca reutilizar chave administrativa. */
 STAFF_MFA_ENCRYPTION_KEY?:string;
 /** Workers AI (binding [ai] do wrangler): gera sugestões de tema da página do cliente. Ausente = recurso indisponível (503). */
 AI?:{run(model:string,input:unknown):Promise<unknown>};
}
export interface HubState {
 acceptWebSocket(socket:WebSocket):void;
 getWebSockets():WebSocket[];
}
