/** Vértice P0/P1 — API de catálogo isolada por restaurante, inativa sem entitlement.
 * Contrato novo. Não altera rotas NFC, WAITER, BILL ou quick requests já existentes.
 */
import {normalizeMenuOffer,publicMenuPricing} from './domain/verticeMenuOffers';
import {normalizeMenuOptionGroups} from './domain/verticeMenuOptions';
import {publicNativeMenuAllowed} from './publicMenuMode';
import {type StaffHelpers} from './verticeStaffRoutes';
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
const modulesSql=`SELECT menu_enabled,orders_enabled,staff_enabled,kds_enabled,billing_enabled,manual_print_enabled,loyalty_enabled
 FROM vertice_restaurant_modules WHERE restaurant_id=?`;
const categoryFields=`id,name,position,visible,revision,created_at,updated_at`;
const productFields=`id,category_id AS categoryId,name,description,price_cents AS priceCents,
 photo_url AS photoUrl,availability,position,revision,created_at,updated_at`;
const changed=(r:{meta?:{changes?:number}}|undefined)=>Number(r?.meta?.changes??0)>0;

export async function handleVerticeCatalogRoute(req:Request,url:URL,db:Database,h:Helpers):Promise<Response|null>{
 const path=url.pathname,m=req.method;
 const presentation=path.match(/^\/api\/v1\/restaurant\/vertice\/menu\/products\/(vmp_[a-f0-9-]{16,64})\/presentation$/);
 const optionPublish=path.match(/^\/api\/v1\/restaurant\/vertice\/menu\/products\/(vmp_[a-f0-9-]{16,64})\/option-publish$/);
 const optionDraft=path.match(/^\/api\/v1\/restaurant\/vertice\/menu\/products\/(vmp_[a-f0-9-]{16,64})\/option-draft$/);
 const backOffice=!!optionDraft||!!optionPublish||!!presentation||path==='/api/v1/restaurant/vertice/modules'||
   path==='/api/v1/restaurant/vertice/menu'||
   path==='/api/v1/restaurant/vertice/menu/categories'||
   path==='/api/v1/restaurant/vertice/menu/products'||
   /^\/api\/v1\/restaurant\/vertice\/menu\/(categories\/vmc_|products\/vmp_)[a-f0-9-]{16,64}$/.test(path);
 const publicTag=path.match(/^\/api\/v1\/public\/tags\/([A-Za-z0-9_-]{20,100})\/vertice\/menu$/);
 if(!backOffice&&!publicTag)return null;
 if(publicTag){
  if(m!=='GET')return h.fail(405,'METHOD_NOT_ALLOWED');
  const tag=await h.one(db,`SELECT n.restaurant_id,n.status AS tag_status,n.retired_at,
   t.status AS table_status,r.status AS restaurant_status,r.public_menu_mode,
   COALESCE(v.menu_enabled,0) AS menu_enabled
   FROM nfc_tags n JOIN tables t ON t.id=n.table_id AND t.restaurant_id=n.restaurant_id
   JOIN restaurants r ON r.id=n.restaurant_id
   LEFT JOIN vertice_restaurant_modules v ON v.restaurant_id=n.restaurant_id
   WHERE n.public_tag_id=?`,publicTag[1]);
  if(!tag)return h.fail(404,'TAG_INVALID');
  if(tag.tag_status!=='ACTIVE'||tag.retired_at||tag.table_status!=='ACTIVE'||tag.restaurant_status!=='ACTIVE')
   return h.fail(403,'TABLE_BLOCKED');
  if(tag.menu_enabled!==1||!publicNativeMenuAllowed(tag.public_menu_mode))return h.fail(404,'VERTICE_MENU_NOT_AVAILABLE');
  const categories=await h.all(db,`SELECT ${categoryFields} FROM vertice_menu_categories WHERE restaurant_id=? AND visible=1 ORDER BY position,id LIMIT 150`,tag.restaurant_id);
  const products=await h.all(db,`SELECT p.id,p.category_id AS categoryId,p.name,p.description,p.price_cents AS priceCents,
    p.photo_url AS photoUrl,p.availability,p.position,p.revision,p.option_groups_json,p.featured,p.product_kind,p.offer_json
   FROM vertice_menu_products p JOIN vertice_menu_categories c
   ON c.id=p.category_id AND c.restaurant_id=p.restaurant_id
   WHERE p.restaurant_id=? AND p.availability<>'ARCHIVED' AND c.visible=1
   ORDER BY c.position,p.position,p.id LIMIT 750`,tag.restaurant_id);
  const pricedAt=h.now();
  return h.json({categories:categories.map(x=>({id:x.id,name:x.name,position:x.position})),
   products:products.map(x=>({id:x.id,categoryId:x.categoryId,name:x.name,description:x.description,
    ...publicMenuPricing(x.priceCents,x.offer_json,pricedAt),...(x.featured===1?{featured:true}:{}),...(x.product_kind==='COMBO'?{kind:'COMBO'}:{}),photoUrl:x.photoUrl,availability:x.availability,position:x.position,revision:x.revision,...(x.option_groups_json!=='[]'?{optionGroups:JSON.parse(x.option_groups_json)}:{})}))});
 }
 // Portal é a fonte de tenant. 05/12/2026 (decisão do proprietário): o login do restaurante edita o cardápio
 // mesmo com Equipe ligada; não exige mais a gerência conectada no mesmo navegador.
 const auth=await h.auth(req,db),rid=auth.restaurant_id;
 const row=await h.one(db,modulesSql,rid);
 const modules=readVerticeModules(row as ModuleDatabaseRow|null);
 if(path==='/api/v1/restaurant/vertice/modules'){
  if(m!=='GET')return h.fail(405,'METHOD_NOT_ALLOWED');
  const restaurant=modules.staff?await h.one(db,'SELECT slug FROM restaurants WHERE id=?',rid):null;
  return h.json({modules,...(restaurant?.slug?{restaurantSlug:restaurant.slug}:{})});
 }
 if(!modules.menu)return h.fail(404,'VERTICE_MENU_NOT_AVAILABLE');
 const portalToken=h.cookies(req).tooru_rest;
 if(!await csrfAllowed(req,'restaurant-catalog',portalToken,h.digest))return h.fail(403,'CSRF_FAILED');
 const canEdit=true;
 if(m==='GET'&&path==='/api/v1/restaurant/vertice/menu'){
  const [categories,products]=await Promise.all([
   h.all(db,`SELECT ${categoryFields} FROM vertice_menu_categories WHERE restaurant_id=? ORDER BY position,id LIMIT 150`,rid),
   h.all(db,`SELECT ${productFields} FROM vertice_menu_products WHERE restaurant_id=? ORDER BY position,id LIMIT 750`,rid)
  ]);
  const setup=await h.one(db,'SELECT r.slug,r.public_menu_mode,o.order_mode,o.nfc_needs_approval FROM restaurants r LEFT JOIN vertice_order_settings o ON o.restaurant_id=r.id WHERE r.id=?',rid);
  return h.json({categories,products,canEdit,staffRequired:false,orderSetup:{nativeVisible:publicNativeMenuAllowed(setup?.public_menu_mode),orders:modules.orders,staff:modules.staff,kds:modules.kds,billing:modules.billing,mode:setup?.order_mode??null,approval:setup?.nfc_needs_approval==null?null:setup.nfc_needs_approval===1,restaurantSlug:setup?.slug??''},
   csrfToken:await sessionCsrfToken('restaurant-catalog',portalToken,h.digest)});
 }
 // Marcador de autorização e auditoria na mesma transação da mudança, inclusive
 // revalidação de entitlement, sessão de portal e permissão individual.
 const authorize=(at:string,action:string,targetType:string,targetId:string,condition='1=1',args:unknown[]=[])=>{
  const portal=`EXISTS(SELECT 1 FROM auth_sessions a JOIN restaurants r ON r.id=a.restaurant_id
   JOIN vertice_restaurant_modules v ON v.restaurant_id=r.id
   WHERE a.id=? AND a.restaurant_id=? AND a.revoked_at IS NULL AND a.expires_at>? AND r.status='ACTIVE' AND v.menu_enabled=1)`;
  const sql=portal;
  const authArgs=[auth.id,rid,at];
  const id='aud_'+crypto.randomUUID();
  return {statement:db.prepare(`INSERT INTO audit_logs(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
    SELECT ?,?,?,?,?,?,?,? WHERE (${sql}) AND (${condition})`).bind(id,rid,'RESTAURANT',auth.id,action,targetType,targetId,at,...authArgs,...args),
    sql:'EXISTS(SELECT 1 FROM audit_logs WHERE id=? AND restaurant_id=?)',args:[id,rid]};
 };



 if(presentation){
  const id=presentation[1];
  const product=await h.one(db,'SELECT revision,price_cents,featured,product_kind,offer_json,option_groups_json FROM vertice_menu_products WHERE restaurant_id=? AND id=?',rid,id);
  if(!product)return h.fail(404,'PRODUCT_NOT_FOUND');
  if(m==='GET')return h.json({productId:id,revision:product.revision,regularPriceCents:product.price_cents,featured:product.featured===1,kind:product.product_kind,offer:JSON.parse(product.offer_json)});
  if(m!=='PATCH')return h.fail(405,'METHOD_NOT_ALLOWED');
  const body=await h.readBody(req);
  if(Object.keys(body).length!==4||!Number.isSafeInteger(body.revision)||body.revision<1||typeof body.featured!=='boolean'||!['PRODUCT','COMBO'].includes(body.kind)||!Object.prototype.hasOwnProperty.call(body,'offer'))return h.fail(422,'INVALID_PRODUCT_PRESENTATION');
  if(product.revision!==body.revision)return h.fail(409,'PRODUCT_REVISION_CONFLICT');
  const offer=body.offer===null?null:normalizeMenuOffer(body.offer,product.price_cents);
  if(body.offer!==null&&!offer)return h.fail(422,'INVALID_PRODUCT_PRESENTATION');
  // Combo é um produto com escolhas obrigatórias; não cria pedidos-filhos nem estoque fictício.
  const groups=normalizeMenuOptionGroups(JSON.parse(product.option_groups_json));
  if(!groups||body.kind==='COMBO'&&!groups.some(g=>g.min>0))return h.fail(422,'INVALID_PRODUCT_PRESENTATION');
  const saved=offer?{id:crypto.randomUUID(),...offer}:null,at=h.now();
  const proof=authorize(at,'VERTICE_PRODUCT_PRESENTATION_UPDATED','MENU_PRODUCT',id,
   "EXISTS(SELECT 1 FROM vertice_menu_products WHERE restaurant_id=? AND id=? AND revision=? AND availability<>'ARCHIVED')",[rid,id,body.revision]);
  const rs=await db.batch([proof.statement,
   db.prepare(`UPDATE vertice_menu_products SET featured=?,product_kind=?,offer_json=?,revision=revision+1,updated_at=? WHERE restaurant_id=? AND id=? AND revision=? AND ${proof.sql}`).bind(body.featured?1:0,body.kind,JSON.stringify(saved),at,rid,id,body.revision,...proof.args),
   ...h.newEvent(db,rid,'vertice.menu.updated',{kind:'product',id},at,proof.sql,proof.args)]);
  if(!changed(rs[1]))return h.fail(409,'PRODUCT_REVISION_CONFLICT');
  h.notify(rid);return h.json({productId:id,revision:body.revision+1,regularPriceCents:product.price_cents,featured:body.featured,kind:body.kind,offer:saved});
 }

 if(optionPublish){
  const id=optionPublish[1];
  const product=await h.one(db,'SELECT id,revision,price_cents,option_groups_json,product_kind FROM vertice_menu_products WHERE restaurant_id=? AND id=?',rid,id);
  if(!product)return h.fail(404,'PRODUCT_NOT_FOUND');
  if(m==='GET')return h.json({productId:id,productRevision:product.revision,activeGroups:JSON.parse(product.option_groups_json)});
  if(m!=='PATCH')return h.fail(405,'METHOD_NOT_ALLOWED');
  const body=await h.readBody(req);
  if(Object.keys(body).length!==2||!Number.isSafeInteger(body.revision)||body.revision<1||!Number.isSafeInteger(body.productRevision)||body.productRevision<1)return h.fail(422,'INVALID_OPTION_DRAFT');
  const draft=await h.one(db,'SELECT groups_json FROM vertice_menu_option_drafts WHERE restaurant_id=? AND product_id=? AND revision=?',rid,id,body.revision);
  if(!draft||product.revision!==body.productRevision)return h.fail(409,'OPTION_DRAFT_CONFLICT');
  const groups=normalizeMenuOptionGroups(JSON.parse(draft.groups_json));
  if(!groups||groups.some(g=>g.options.filter(o=>o.available).length<g.min)||product.product_kind==='COMBO'&&!groups.some(g=>g.min>0))return h.fail(422,'INVALID_OPTION_DRAFT');
  // Maior composição selecionável deve respeitar o teto monetário do produto.
  const maxExtras=groups.reduce((sum,g)=>sum+g.options.filter(o=>o.available).map(o=>o.extraCents).sort((a,b)=>b-a).slice(0,g.max).reduce((n,v)=>n+v,0),0);
  if(product.price_cents+maxExtras>100000000)return h.fail(422,'INVALID_OPTION_DRAFT');
  const at=h.now(),json=JSON.stringify(groups);
  const proof=authorize(at,'VERTICE_OPTION_GROUPS_PUBLISHED','MENU_PRODUCT',id,
   "EXISTS(SELECT 1 FROM vertice_menu_products WHERE restaurant_id=? AND id=? AND revision=? AND availability<>'ARCHIVED') AND EXISTS(SELECT 1 FROM vertice_menu_option_drafts WHERE restaurant_id=? AND product_id=? AND revision=? AND groups_json=?)",
   [rid,id,body.productRevision,rid,id,body.revision,draft.groups_json]);
  const rs=await db.batch([proof.statement,
   db.prepare(`UPDATE vertice_menu_products SET option_groups_json=?,revision=revision+1,updated_at=? WHERE restaurant_id=? AND id=? AND revision=? AND ${proof.sql}`).bind(json,at,rid,id,body.productRevision,...proof.args),
   ...h.newEvent(db,rid,'vertice.menu.updated',{kind:'product',id},at,proof.sql,proof.args)]);
  if(!changed(rs[1]))return h.fail(409,'OPTION_DRAFT_CONFLICT');
  h.notify(rid);return h.json({productId:id,productRevision:body.productRevision+1,activeGroups:groups});
 }

 // Rascunhos são privados e independentes da revisão/preço do catálogo ativo.
 // Nenhum endpoint de publicação ou consumo no motor de pedidos nesta entrega.
 if(optionDraft){
  const id=optionDraft[1];
  if(m==='GET'){
   const product=await h.one(db,'SELECT id FROM vertice_menu_products WHERE restaurant_id=? AND id=?',rid,id);
   if(!product)return h.fail(404,'PRODUCT_NOT_FOUND');
   const draft=await h.one(db,'SELECT revision,groups_json FROM vertice_menu_option_drafts WHERE restaurant_id=? AND product_id=?',rid,id);
   const groups=normalizeMenuOptionGroups(draft?JSON.parse(draft.groups_json):[]);
   if(!groups)return h.fail(409,'OPTION_DRAFT_INVALID');
   return h.json({productId:id,revision:draft?.revision??0,groups,published:false});
  }
  if(m!=='PATCH')return h.fail(405,'METHOD_NOT_ALLOWED');
  const body=await h.readBody(req);
  if(Object.keys(body).length!==2||!Object.prototype.hasOwnProperty.call(body,'revision')||!Object.prototype.hasOwnProperty.call(body,'groups')||!Number.isSafeInteger(body.revision)||body.revision<0)return h.fail(422,'INVALID_OPTION_DRAFT');
  const groups=normalizeMenuOptionGroups(body.groups);
  if(!groups)return h.fail(422,'INVALID_OPTION_DRAFT');
  const json=JSON.stringify(groups);
  if(new TextEncoder().encode(json).byteLength>7800)return h.fail(422,'INVALID_OPTION_DRAFT');
  const at=h.now(),next=body.revision+1;
  if(!Number.isSafeInteger(next))return h.fail(422,'INVALID_OPTION_DRAFT');
  const proof=authorize(at,'VERTICE_OPTION_DRAFT_SAVED','MENU_PRODUCT',id,
   'EXISTS(SELECT 1 FROM vertice_menu_products WHERE restaurant_id=? AND id=? AND availability<>\'ARCHIVED\') AND COALESCE((SELECT revision FROM vertice_menu_option_drafts WHERE restaurant_id=? AND product_id=?),0)=?',
   [rid,id,rid,id,body.revision]);
  const rs=await db.batch([proof.statement,
   db.prepare(`INSERT INTO vertice_menu_option_drafts(restaurant_id,product_id,revision,groups_json,updated_at)
    SELECT ?,?,?,?,? WHERE ${proof.sql}
    ON CONFLICT(restaurant_id,product_id) DO UPDATE SET revision=excluded.revision,groups_json=excluded.groups_json,updated_at=excluded.updated_at
    WHERE vertice_menu_option_drafts.revision=?`).bind(rid,id,next,json,at,...proof.args,body.revision)]);
  if(!changed(rs[1]))return h.fail(409,'OPTION_DRAFT_CONFLICT');
  return h.json({productId:id,revision:next,groups,published:false});
 }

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
  const existing=await h.one(db,'SELECT offer_json,option_groups_json,revision FROM vertice_menu_products WHERE restaurant_id=? AND id=?',rid,id);
  if(!existing||existing.revision!==body.revision)return h.fail(409,'PRODUCT_REVISION_CONFLICT');
  const currentOffer=JSON.parse(existing.offer_json);
  if(currentOffer&&currentOffer.priceCents>=input.priceCents)return h.fail(422,'INVALID_PRODUCT');
  const activeGroups=normalizeMenuOptionGroups(JSON.parse(existing.option_groups_json));
  if(!activeGroups||input.priceCents+activeGroups.reduce((sum,g)=>sum+g.options.filter(o=>o.available).map(o=>o.extraCents).sort((a,b)=>b-a).slice(0,g.max).reduce((n,v)=>n+v,0),0)>100000000)return h.fail(422,'INVALID_PRODUCT');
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
