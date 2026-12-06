/** Controles HTTP compartilhados do Vértice, alinhados ao Revendas.
 * Não altera cookies legados nem prazos de sessão. O segredo do cookie HttpOnly
 * nunca é devolvido; o token CSRF é derivado com domínio e tipo de sessão distintos.
 */
export type CsrfScope='restaurant-staff-management'|'restaurant-club'|'staff-session'|'client-order'|'restaurant-catalog'|'admin-vertice-modules'|'admin-vertice-team'|'admin-client-theme';
export const MUTATING_METHODS=new Set(['POST','PUT','PATCH','DELETE']);
export function originAllowed(request:Request,appOrigin:string,development=false):boolean{
 if(!MUTATING_METHODS.has(request.method))return true;
 const origin=request.headers.get('origin');
 const allowed=[appOrigin,...(development?['http://localhost:5173','http://127.0.0.1:5173','http://127.0.0.1:8787']:[])];
 if(!origin||!allowed.includes(origin))return false;
 const site=request.headers.get('sec-fetch-site');
 // Em dev, Vite pode encaminhar uma chamada entre origens locais explicitamente autorizadas.
 return site===null||site==='same-origin'||site==='none'||(development&&allowed.slice(1).includes(origin)&&site==='same-site');
}
export async function sessionCsrfToken(scope:CsrfScope,sessionToken:string,digest:(v:string)=>Promise<string>):Promise<string>{
 return digest('vertice-csrf:v1:'+scope+':'+sessionToken);
}
export function equalCsrfToken(supplied:string|null,expected:string):boolean{
 if(!supplied||!/^[a-f0-9]{64}$/.test(supplied)||expected.length!==64)return false;
 let delta=0;
 for(let i=0;i<64;i++)delta|=supplied.charCodeAt(i)^expected.charCodeAt(i);
 return delta===0;
}
export async function csrfAllowed(request:Request,scope:CsrfScope,sessionToken:string|undefined,digest:(v:string)=>Promise<string>,header='x-csrf-token'):Promise<boolean>{
 if(!MUTATING_METHODS.has(request.method))return true;
 if(!sessionToken)return false;
 return equalCsrfToken(request.headers.get(header),await sessionCsrfToken(scope,sessionToken,digest));
}
