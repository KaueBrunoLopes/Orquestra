/** Revalidação transacional de permissões; a decisão de papel/MFA é compartilhada com o guard HTTP. */
import {canStaffPerform,STAFF_ROLES,type Permission} from '../verticeStaffSeats';
import type {StaffPrincipal} from '../verticeStaffRoutes';
export function staffWriteGuard(p:StaffPrincipal,permission:Permission,at:string){
 const allowed=STAFF_ROLES.filter(role=>canStaffPerform({role,active:true,deviceAuthorized:true,managerMfaVerified:true,permissions:{[permission]:true}},permission));
 const defaults=STAFF_ROLES.filter(role=>canStaffPerform({role,active:true,deviceAuthorized:true,managerMfaVerified:true},permission));
 const roles=(v:readonly string[])=>v.length?v.map(x=>"'"+x+"'").join(','):"''";
 const mfa=['MANAGE_STAFF','CONFIGURE_OPERATION','APPLY_REFUND'].includes(permission)?"AND (m.role<>'MANAGER' OR s.mfa_verified_at IS NOT NULL)":"";
 return {sql:`EXISTS(SELECT 1 FROM vertice_staff_sessions s
 JOIN vertice_staff_members m ON m.restaurant_id=s.restaurant_id AND m.id=s.staff_id
 JOIN vertice_staff_devices d ON d.restaurant_id=s.restaurant_id AND d.id=s.device_id
 JOIN restaurants r ON r.id=s.restaurant_id JOIN vertice_restaurant_modules v ON v.restaurant_id=r.id
 WHERE s.restaurant_id=? AND s.id=? AND s.staff_id=? AND s.device_id=? AND s.revoked_at IS NULL AND s.expires_at>?
 AND m.status='ACTIVE' AND d.status='AUTHORIZED' AND r.status='ACTIVE' AND v.staff_enabled=1
 AND m.role IN (${roles(allowed)}) ${mfa}
 AND (${permission==='CANCEL_PREPARATION'?"m.role='WAITER' OR ":''}COALESCE(
 (SELECT allowed FROM vertice_staff_overrides WHERE restaurant_id=m.restaurant_id AND staff_id=m.id AND permission=?),
 (SELECT allowed FROM vertice_role_grants WHERE restaurant_id=m.restaurant_id AND role=m.role AND permission=?),
 CASE WHEN m.role IN (${roles(defaults)}) THEN 1 ELSE 0 END)=1))`,
 args:[p.restaurantId,p.sessionId,p.staffId,p.deviceId,at,permission,permission]};
}
