/** ORQUESTRA 3.6-A3 — listagem paginada de restaurantes para o Admin TOORU.
 * Somente leitura e somente após adminAuth com MFA. Não altera a API legada da sidebar.
 */
export const ADMIN_CATALOG_PAGE_SIZE=10;
export type AdminCatalogStatus='ALL'|'ACTIVE'|'SUSPENDED';

export function adminCatalogFilters(params:URLSearchParams){
 const query=(params.get('query')??'').trim();
 const status=params.get('status')??'ALL';
 const rawPage=params.get('page')??'0';
 if(query.length>80 || !['ALL','ACTIVE','SUSPENDED'].includes(status) ||
   !/^(0|[1-9][0-9]{0,4})$/.test(rawPage) || Number(rawPage)>10000){
  throw new Error('INVALID_CATALOG_FILTER');
 }
 // LIKE aceita curingas; escapar \, % e _ impede que uma busca literal vire filtro irrestrito.
 const searchLike='%'+query.replace(/[\\%_]/g,char=>'\\'+char)+'%';
 const page=Number(rawPage);
 return {query,status:status as AdminCatalogStatus,page,
  pageSize:ADMIN_CATALOG_PAGE_SIZE,offset:page*ADMIN_CATALOG_PAGE_SIZE,
  binds:[query,searchLike,searchLike,status,status] as const};
}
const ADMIN_CATALOG_WHERE=String.raw`WHERE r.deleted_at IS NULL AND (? = '' OR (r.name LIKE ? ESCAPE '\' OR r.slug LIKE ? ESCAPE '\'))
 AND (? = 'ALL' OR r.status = ?)`;
export const ADMIN_CATALOG_COUNT_SQL='SELECT COUNT(*) AS total FROM restaurants r '+ADMIN_CATALOG_WHERE;
export const ADMIN_CATALOG_ROWS_SQL=String.raw`SELECT r.id,r.name,r.slug,r.status,r.timezone,r.menu_url,r.public_menu_mode,r.logo_url,r.cover_url,
 COALESCE((SELECT vm.menu_enabled FROM vertice_restaurant_modules vm WHERE vm.restaurant_id=r.id),0) AS native_menu_enabled,
 r.primary_color,r.accent_color,r.welcome_message,r.welcome_subtitle,
 (SELECT COUNT(*) FROM tables t WHERE t.restaurant_id=r.id AND t.service_kind='TABLE' AND t.deleted_at IS NULL) AS table_count,
 /* Somente página (LIMIT 10): consulta o último chamado retido, de qualquer estado.
    Inclui atendimento normal e solicitação rápida, sem gravar status nem Cron.
    NULL quando não há registros disponíveis pela política de retenção. */
 NULLIF(MAX(
  COALESCE((SELECT MAX(s.created_at) FROM service_requests s WHERE s.restaurant_id=r.id),''),
  COALESCE((SELECT MAX(q.created_at) FROM quick_requests q WHERE q.restaurant_id=r.id),'')
 ),'') AS last_request_at
 FROM restaurants r ${ADMIN_CATALOG_WHERE}
 ORDER BY r.name COLLATE NOCASE,r.id LIMIT ? OFFSET ?`;
export function adminCatalogTotal(row:Record<string,unknown>|null){
 const total=Number(row?.total);
 if(!Number.isSafeInteger(total)||total<0)throw new Error('INVALID_CATALOG_TOTAL');
 return total;
}
