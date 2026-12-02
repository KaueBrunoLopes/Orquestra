/** Vértice P0/P1 — API de catálogo isolada por restaurante, inativa sem entitlement.
 * Contrato novo. Não altera rotas NFC, WAITER, BILL ou quick requests já existentes.
 */
import {staffWriteGuard} from './auth/staffWriteGuard';
import {verticeStaffAuth,staffMay,STAFF_SESSION_COOKIE,type StaffHelpers,type StaffPrincipal} from './verticeStaffRoutes';
import {csrfAllowed,sessionCsrfToken} from './auth/requestSecurity';
import type {Database,Prepared} from './platform';
import {normalizeCategory,normalizeProduct,readVerticeModules,isCategoryId,isProductId,type ModuleDatabaseRow} from './verticeCatalog';

type Row=Record<string,any>;
type Helpers=StaffHelpers&{
 auth:(req:Request,db:Database)=>Promise<Row>;
 one:(db:Database,sql:string,...values:unknown[])=>Promise<Row|null>;
 all:(db:Database,sql:string,...values:unknown[])=>Promise<Row[]>;
 readBody:(req:Request)=>Promise<any>;
 fail:(status:number,code:string)=>never;
 json:(data:unknown,status?:number)=>Response;
 now:()=>string;
 cookies:(req:Request)=>Record<string,string>;
 digest:(v:string)=>Promise<string>;
 newEvent:(db:Database,rid:string,type:string,payload:unknown,at:string,predicate?:string,params?:unknown[])=>Prepared[];
 notify:(rid:string)=>void;
};
const modulesSql=`SELECT menu_enabled,orders_enabled,staff_enabled,kds_enabled,billing_enabled,manual_print_enabled
 FROM vertice_restaurant_modules WHERE restaurant_id=?`;
const categoryFields=`id,name,position,visible,revision,created_at,updated_at`;
const productFields=`id,category_id AS categoryId,name,description,price_cents AS priceCents,
 photo_url AS photoUrl,availability,position,revision,created_at,updated_at`;
const changed=(r:{meta?:{changes?:number}}|undefined)=>Number(r?.meta?.changes??0)>0;

export async function handleVerticeCatalogRoute(req:Request,url:URL,db:Database,h:Helpers):Promise<Response|null>{
 const path=url.pathname,m=req.method;
 const backOffice=path==='/api/v1/restaurant/vertice/modules'||
   path==='/api/v1/restaurant/vertice/menu'||
   path==='/api/v1/restaurant/vertice/menu/categories'||
   path==='/api/v1/restaurant/vertice/menu/products'||
   /^\/api\/v1\/restaurant\/vertice\/menu\/(categories\/vmc_|products\/vmp_)[a-f0-9-]{16,64}$/.test(path);
 const publicTag=path.match(/^\/api\/v1\/public\/tags\/([A-Za-z0-9_-]{20,100})\/vertice\/menu$/);
 if(!backOffice&&!publicTag)return null;
 if(publicTag){
  if(m!=='GET')return h.fail(405,'METHOD_NOT_ALLOWED');
  const tag=await h.one(db,`SELECT n.restaurant_id,n.status AS tag_status,n.retired_at,
   t.status AS table_status,r.status AS restaurant_status,
   COALESCE(v.menu_enabled,0) AS menu_enabled
   FROM nfc_tags n JOIN tables t ON t.id=n.table_id AND t.restaurant_id=n.restaurant_id
   JOIN restaurants r ON r.id=n.restaurant_id
   LEFT JOIN vertice_restaurant_modules v ON v.restaurant_id=n.restaurant_id
   WHERE n.public_tag_id=?`,publicTag[1]);
  if(!tag)return h.fail(404,'TAG_INVALID');
  if(tag.tag_status!=='ACTIVE'||tag.retired_at||tag.table_status!=='ACTIVE'||tag.restaurant_status!=='ACTIVE')
   return h.fail(403,'TABLE_BLOCKED');
  if(tag.menu_enabled!==1)return h.fail(404,'VERTICE_MENU_NOT_AVAILABLE');
  const categories=await h.all(db,`SELECT ${categoryFields} FROM vertice_menu_categories WHERE restaurant_id=? AND visible=1 ORDER BY position,id LIMIT 150`,tag.restaurant_id);
  const products=await h.all(db,`SELECT p.id,p.category_id AS categoryId,p.name,p.description,p.price_cents AS priceCents,
    p.photo_url AS photoUrl,p.availability,p.position,p.revision
   FROM vertice_menu_products p JOIN vertice_menu_categories c
   ON c.id=p.category_id AND c.restaurant_id=p.restaurant_id
   WHERE p.restaurant_id=? AND p.availability<>'ARCHIVED' AND c.visible=1
   ORDER BY c.position,p.position,p.id LIMIT 750`,tag.restaurant_id);
  return h.json({categories:categories.map(x=>({id:x.id,name:x.name,position:x.position})),
   products:products.map(x=>({id:x.id,categoryId:x.categoryId,name:x.name,description:x.description,
    priceCents:x.priceCents,photoUrl:x.photoUrl,availability:x.availability,position:x.position,revision:x.revision}))});
 }
 // Portal permanece fonte de tenant; quando staff está ON exige identidade individual e EDIT_MENU.
 const auth=await h.auth(req,db),rid=auth.restaurant_id;
 const row=await h.one(db,modulesSql,rid);
 const modules=readVerticeModules(row as ModuleDatabaseRow|null);
 if(path==='/api/v1/restaurant/vertice/modules'){
  if(m!=='GET')return h.fail(405,'METHOD_NOT_ALLOWED');
  return h.json({modules});
 }
 if(!modules.menu)return h.fail(404,'VERTICE_MENU_NOT_AVAILABLE');
 const portalToken=h.cookies(req).tooru_rest;
 if(!await csrfAllowed(req,'restaurant-catalog',portalToken,h.digest))return h.fail(403,'CSRF_FAILED');
 let principal:StaffPrincipal|null=null;
 if(modules.staff){
  try{
   const p=await verticeStaffAuth(req,db,h,'x-staff-csrf-token');
   if(p.restaurantId===rid&&staffMay(p,'EDIT_MENU')&&(p.role!=='MANAGER'||p.managerMfaVerified))principal=p;
  }catch{/* leitura consultiva; nenhuma escrita sem as duas sessões */}
 }
 const canEdit=!modules.staff||!!principal;
 if(m==='GET'&&path==='/api/v1/restaurant/vertice/menu'){
  const [categories,products]=await Promise.all([
   h.all(db,`SELECT ${categoryFields} FROM vertice_menu_categories WHERE restaurant_id=? ORDER BY position,id LIMIT 150`,rid),
   h.all(db,`SELECT ${productFields} FROM vertice_menu_products WHERE restaurant_id=? ORDER BY position,id LIMIT 750`,rid)
  ]);
  return h.json({categories,products,canEdit,staffRequired:modules.staff,
   ...(principal?{staffCsrfToken:await sessionCsrfToken('staff-session',h.cookies(req)[STAFF_SESSION_COOKIE],h.digest)}:{}),
   csrfToken:await sessionCsrfToken('restaurant-catalog',portalToken,h.digest)});
 }
 if(!canEdit)return h.fail(403,'CATALOG_STAFF_REQUIRED');
 // Marcador de autorização e auditoria na mesma transação da mudança, inclusive
 // revalidação de entitlement, sessão de portal e permissão individual.
 const authorize=(at:string,action:string,targetType:string,targetId:string,condition='1=1',args:unknown[]=[])=>{
  const portal=`EXISTS(SELECT 1 FROM auth_sessions a JOIN restaurants r ON r.id=a.restaurant_id
   JOIN vertice_restaurant_modules v ON v.restaurant_id=r.id
   WHERE a.id=? AND a.restaurant_id=? AND a.revoked_at IS NULL AND a.expires_at>? AND r.status='ACTIVE' AND v.menu_enabled=1 AND v.staff_enabled=?)`;
  const guard=principal?staffWriteGuard(principal,'EDIT_MENU',at):null;
  const mfa=principal?" AND EXISTS(SELECT 1 FROM vertice_staff_sessions s JOIN vertice_staff_members m ON m.id=s.staff_id AND m.restaurant_id=s.restaurant_id WHERE s.id=? AND s.restaurant_id=? AND (m.role<>'MANAGER' OR s.mfa_verified_at IS NOT NULL))":"";
  const sql=portal+(guard?" AND "+guard.sql+mfa:"");
  const authArgs=[auth.id,rid,at,principal?1:0,...(guard?.args??[]),...(principal?[principal.sessionId,rid]:[])];
  const id='aud_'+crypto.randomUUID();
  return {statement:db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
    SELECT ?,?,?,?,?,?,?,? WHERE (${sql}) AND (${condition})`).bind(id,rid,principal?'STAFF':'RESTAURANT',principal?.staffId??auth.id,action,targetType,targetId,at,...authArgs,...args),
    sql:'EXISTS(SELECT 1 FROM audit_logs WHERE id=? AND restaurant_id=?)',args:[id,rid]};
 };
 if(m==='POST'&&path==='/api/v1/restaurant/vertice/menu/categories'){
  const input=normalizeCategory(await h.readBody(req));
  if(!input)return h.fail(422,'INVALID_CATEGORY');
  const id='vmc_'+crypto.randomUUID(),at=h.now(),proof=authorize(at,'VERTICE_CATEGORY_CREATED','MENU_CATEGORY',id);
  const rs=await db.batch([proof.statement,
   db.prepare(`INSERT INTO vertice_menu_categories(id,restaurant_id,name,position,visible,created_at,updated_at)
   SELECT ?,?,?,?,?,?,? WHERE ${proof.sql}`).bind(id,rid,input.name,input.position,input.visible?1:0,at,at,...proof.args),
   ...h.newEvent(db,rid,'vertice.menu.updated',{kind:'category',id},at,proof.sql,proof.args)
  ]);
  if(!changed(rs[1]))return h.fail(409,'CATEGORY_CREATE_CONFLICT');
  h.notify(rid);
  return h.json({id,revision:1,...input},201);
 }
 if(m==='POST'&&path==='/api/v1/restaurant/vertice/menu/products'){
  const input=normalizeProduct(await h.readBody(req));
  if(!input)return h.fail(422,'INVALID_PRODUCT');
  const id='vmp_'+crypto.randomUUID(),at=h.now();
  const proof=authorize(at,'VERTICE_PRODUCT_CREATED','MENU_PRODUCT',id,'EXISTS(SELECT 1 FROM vertice_menu_categories WHERE id=? AND restaurant_id=?)',[input.categoryId,rid]);
  const rs=await db.batch([proof.statement,
   db.prepare(`INSERT INTO vertice_menu_products(id,restaurant_id,category_id,name,description,price_cents,photo_url,availability,position,created_at,updated_at)
     SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${proof.sql}`)
    .bind(id,rid,input.categoryId,input.name,input.description,input.priceCents,input.photoUrl,input.availability,input.position,at,at,...proof.args),
   ...h.newEvent(db,rid,'vertice.menu.updated',{kind:'product',id},at,proof.sql,proof.args)
  ]);
  if(!changed(rs[1]))return h.fail(409,'CATEGORY_NOT_FOUND');
  h.notify(rid);
  return h.json({id,revision:1,...input},201);
 }
 const categoryEdit=path.match(/^\/api\/v1\/restaurant\/vertice\/menu\/categories\/(vmc_[a-f0-9-]{16,64})$/);
 if(m==='PATCH'&&categoryEdit){
  const id=categoryEdit[1],body=await h.readBody(req),input=normalizeCategory(body);
  if(!isCategoryId(id)||!input||!Number.isSafeInteger(body.revision)||body.revision<1)return h.fail(422,'INVALID_CATEGORY');
  const at=h.now(),proof=authorize(at,'VERTICE_CATEGORY_UPDATED','MENU_CATEGORY',id,
   'EXISTS(SELECT 1 FROM vertice_menu_categories WHERE id=? AND restaurant_id=? AND revision=?)',[id,rid,body.revision]);
  const rs=await db.batch([proof.statement,
   db.prepare(`UPDATE vertice_menu_categories SET name=?,position=?,visible=?,revision=revision+1,updated_at=?
     WHERE id=? AND restaurant_id=? AND revision=? AND ${proof.sql}`)
     .bind(input.name,input.position,input.visible?1:0,at,id,rid,body.revision,...proof.args),
   ...h.newEvent(db,rid,'vertice.menu.updated',{kind:'category',id},at,proof.sql,proof.args)
  ]);
  if(!changed(rs[1]))return h.fail(409,'CATEGORY_REVISION_CONFLICT');
  h.notify(rid);
  return h.json({id,revision:body.revision+1,...input});
 }
 const productEdit=path.match(/^\/api\/v1\/restaurant\/vertice\/menu\/products\/(vmp_[a-f0-9-]{16,64})$/);
 if(m==='PATCH'&&productEdit){
  const id=productEdit[1],body=await h.readBody(req),input=normalizeProduct(body);
  if(!isProductId(id)||!input||!Number.isSafeInteger(body.revision)||body.revision<1)return h.fail(422,'INVALID_PRODUCT');
  const at=h.now(),proof=authorize(at,'VERTICE_PRODUCT_UPDATED','MENU_PRODUCT',id,
   'EXISTS(SELECT 1 FROM vertice_menu_products WHERE id=? AND restaurant_id=? AND revision=?) AND EXISTS(SELECT 1 FROM vertice_menu_categories WHERE id=? AND restaurant_id=?)',
   [id,rid,body.revision,input.categoryId,rid]);
  const rs=await db.batch([proof.statement,
   db.prepare(`UPDATE vertice_menu_products SET category_id=?,name=?,description=?,price_cents=?,photo_url=?,
    availability=?,position=?,revision=revision+1,updated_at=? WHERE id=? AND restaurant_id=? AND revision=? AND ${proof.sql}`)
    .bind(input.categoryId,input.name,input.description,input.priceCents,input.photoUrl,input.availability,input.position,at,id,rid,body.revision,...proof.args),
   ...h.newEvent(db,rid,'vertice.menu.updated',{kind:'product',id},at,proof.sql,proof.args)
  ]);
  if(!changed(rs[1]))return h.fail(409,'PRODUCT_REVISION_CONFLICT');
  h.notify(rid);
  return h.json({id,revision:body.revision+1,...input});
 }
 return h.fail(405,'METHOD_NOT_ALLOWED');
}
