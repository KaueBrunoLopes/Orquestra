import type {Database,Env} from '../platform';
import type {StaffHelpers,StaffPrincipal} from '../verticeStaffRoutes';
import {MFA_ENROLLMENT_MS,MFA_ATTEMPT_WINDOW_MS,MFA_MAX_ATTEMPTS,staffMfaKeyReady,generateStaffTotpSecret,sealStaffTotp,openStaffTotp,freshStaffTotp,recoveryDigest,createStaffRecoveryCodes} from './staffMfa';

const changed=(r:{meta?:{changes?:number}}|undefined)=>Number(r?.meta?.changes??0)===1;
const prefix='/api/v1/vertice/staff/mfa/';
const validSession=`EXISTS(SELECT 1 FROM vertice_staff_sessions s
 JOIN vertice_staff_members m ON m.id=s.staff_id AND m.restaurant_id=s.restaurant_id
 JOIN vertice_staff_devices d ON d.id=s.device_id AND d.restaurant_id=s.restaurant_id
 JOIN restaurants r ON r.id=s.restaurant_id
 JOIN vertice_restaurant_modules v ON v.restaurant_id=s.restaurant_id
 WHERE s.id=? AND s.restaurant_id=? AND s.staff_id=? AND s.revoked_at IS NULL AND s.expires_at>?
 AND m.status='ACTIVE' AND m.role='MANAGER' AND d.status='AUTHORIZED' AND r.status='ACTIVE' AND v.staff_enabled=1)`;

export async function handleStaffMfa(req:Request,path:string,db:Database,env:Env,h:StaffHelpers,p:StaffPrincipal):Promise<Response>{
 if(!path.startsWith(prefix))h.fail(404,'NOT_FOUND');
 if(p.role!=='MANAGER')h.fail(403,'STAFF_MFA_MANAGER_ONLY');
 const rid=p.restaurantId,sid=p.staffId,at=h.now(),session=p.sessionId;
 const sessionArgs=[session,rid,sid,at];
 const action=path.slice(prefix.length);
 const factor=await h.one(db,`SELECT secret_ciphertext,enrollment_session_id,enrollment_expires_at,activated_at,last_step
 FROM vertice_staff_mfa WHERE restaurant_id=? AND staff_id=?`,rid,sid);
 if(action==='status'&&req.method==='GET'){
  return h.json({enrolled:!!factor?.activated_at,verified:p.managerMfaVerified,
   configured:staffMfaKeyReady(env.STAFF_MFA_ENCRYPTION_KEY)});
 }
 if(req.method!=='POST')h.fail(405,'METHOD_NOT_ALLOWED');
 if(!staffMfaKeyReady(env.STAFF_MFA_ENCRYPTION_KEY))h.fail(503,'STAFF_MFA_NOT_CONFIGURED');
 const encryptionKey=env.STAFF_MFA_ENCRYPTION_KEY;
 const audit=(name:string,nonce:string,source:'factor'|'recovery')=>db.prepare(`INSERT INTO vertice_staff_audit(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
 SELECT ?,?,'STAFF',?,?,'SESSION',?,? WHERE EXISTS(SELECT 1 FROM vertice_staff_mfa${source==='recovery'?'_recovery':''}
 WHERE restaurant_id=? AND staff_id=? AND proof_nonce=?)`).bind('vsa_'+crypto.randomUUID(),rid,sid,name,session,at,rid,sid,nonce);
 if(action==='enroll'){
  // Bootstrap: além da sessão individual PIN/aparelho, exige portal autenticado do MESMO restaurante.
  // Não substitui/redefine fator já ativo. Perda de todos os fatores exige recuperação assistida.
  const portal=await h.restaurantAuth(req,db);
  if(portal.restaurant_id!==rid)h.fail(403,'STAFF_MFA_ENROLLMENT_DENIED');
  if(factor?.activated_at)h.fail(409,'STAFF_MFA_ALREADY_ENROLLED');
  await h.throttle(db,'staff-mfa-enroll',rid+':'+sid,3,MFA_ATTEMPT_WINDOW_MS);
  const secret=generateStaffTotpSecret(),sealed=await sealStaffTotp(secret,encryptionKey,rid,sid);
  const until=new Date(Date.parse(at)+MFA_ENROLLMENT_MS).toISOString();
  const result=await db.batch([
   db.prepare(`INSERT INTO vertice_staff_mfa(restaurant_id,staff_id,secret_ciphertext,enrollment_session_id,enrollment_expires_at)
    SELECT ?,?,?,?,? WHERE ${validSession}
    ON CONFLICT(restaurant_id,staff_id) DO UPDATE SET secret_ciphertext=excluded.secret_ciphertext,
    enrollment_session_id=excluded.enrollment_session_id,enrollment_expires_at=excluded.enrollment_expires_at
    WHERE vertice_staff_mfa.activated_at IS NULL AND (vertice_staff_mfa.enrollment_session_id=excluded.enrollment_session_id
      OR vertice_staff_mfa.enrollment_expires_at<=?)`).bind(rid,sid,sealed,session,until,...sessionArgs,at)
  ]);
  if(!changed(result[0]))h.fail(409,'STAFF_MFA_ENROLLMENT_CONFLICT');
  const label=encodeURIComponent('Orquestra Restaurante:'+p.displayName);
  return h.json({secret,otpauthUri:'otpauth://totp/'+label+'?secret='+secret+'&issuer=V%C3%A9rtice&algorithm=SHA1&digits=6&period=30',expiresAt:until},201);
 }
 if(action==='rotate-start'||action==='rotate-confirm'){
  if(!factor?.activated_at)h.fail(409,'STAFF_MFA_ENROLLMENT_REQUIRED');
  await h.throttle(db,'staff-mfa-proof',rid+':'+sid,MFA_MAX_ATTEMPTS,MFA_ATTEMPT_WINDOW_MS);
  const body=await h.readBody(req);
  if(action==='rotate-start'){
   if(!body||typeof body!=='object'||!['TOTP','RECOVERY'].includes(body.method)||Object.keys(body).some(k=>!['method','code'].includes(k)))h.fail(422,'STAFF_MFA_INVALID');
   const method=body.method as 'TOTP'|'RECOVERY';
   let proof:string;
   if(method==='RECOVERY'){
    const hash=await recoveryDigest(rid,sid,body.code);
    if(!hash||!await h.one(db,'SELECT 1 AS ok FROM vertice_staff_mfa_recovery WHERE restaurant_id=? AND staff_id=? AND code_digest=? AND used_at IS NULL',rid,sid,hash))h.fail(401,'STAFF_MFA_INVALID');
    proof=hash;
   }else{
    let old:string;
    try{old=await openStaffTotp(factor.secret_ciphertext,encryptionKey,rid,sid);}catch{h.fail(503,'STAFF_MFA_NOT_CONFIGURED');}
    const step=await freshStaffTotp(old,body.code,Number(factor.last_step),Date.parse(at));
    if(step===null)h.fail(401,'STAFF_MFA_INVALID');
    proof=String(step);
   }
   const secret=generateStaffTotpSecret(),sealed=await sealStaffTotp(secret,encryptionKey,rid,sid),id=crypto.randomUUID();
   const until=new Date(Date.parse(at)+MFA_ENROLLMENT_MS).toISOString();
   // A prova é reservada pelo candidato, não consumida até a troca atômica.
   // Abandonar o cadastro não inutiliza o último código de recuperação.
   const rs=await db.batch([
    db.prepare(`INSERT INTO vertice_staff_mfa_rotations(restaurant_id,staff_id,rotation_id,session_id,old_ciphertext,new_ciphertext,proof_kind,proof_value,expires_at)
     SELECT ?,?,?,?,?,?,?,?,? WHERE ${validSession}
     AND EXISTS(SELECT 1 FROM vertice_staff_mfa f WHERE f.restaurant_id=? AND f.staff_id=? AND f.activated_at IS NOT NULL AND f.secret_ciphertext=?
      AND ((?='TOTP' AND f.last_step<CAST(? AS INTEGER)) OR (?='RECOVERY' AND EXISTS(SELECT 1 FROM vertice_staff_mfa_recovery c WHERE c.restaurant_id=f.restaurant_id AND c.staff_id=f.staff_id AND c.code_digest=? AND c.used_at IS NULL))))
     ON CONFLICT(restaurant_id,staff_id) DO UPDATE SET rotation_id=excluded.rotation_id,session_id=excluded.session_id,old_ciphertext=excluded.old_ciphertext,new_ciphertext=excluded.new_ciphertext,proof_kind=excluded.proof_kind,proof_value=excluded.proof_value,expires_at=excluded.expires_at
     WHERE vertice_staff_mfa_rotations.session_id=excluded.session_id OR vertice_staff_mfa_rotations.expires_at<=?`)
     .bind(rid,sid,id,session,factor.secret_ciphertext,sealed,method,proof,until,...sessionArgs,rid,sid,factor.secret_ciphertext,method,proof,method,proof,at),
    db.prepare(`INSERT INTO vertice_staff_audit(id,restaurant_id,actor_type,actor_ref,action,target_type,target_id,occurred_at)
     SELECT ?,?,'STAFF',?,'STAFF_MFA_ROTATION_STARTED','SESSION',?,? WHERE EXISTS(SELECT 1 FROM vertice_staff_mfa_rotations WHERE restaurant_id=? AND staff_id=? AND rotation_id=?)`)
     .bind('vsa_'+crypto.randomUUID(),rid,sid,session,at,rid,sid,id)
   ]);
   if(!changed(rs[0]))h.fail(409,'STAFF_MFA_ROTATION_CONFLICT');
   const label=encodeURIComponent('Orquestra Restaurante:'+p.displayName);
   return h.json({rotationId:id,secret,otpauthUri:'otpauth://totp/'+label+'?secret='+secret+'&issuer=V%C3%A9rtice&algorithm=SHA1&digits=6&period=30',expiresAt:until},201);
  }
  if(!body||typeof body!=='object'||typeof body.rotationId!=='string'||!/^[a-f0-9-]{36}$/.test(body.rotationId)||Object.keys(body).some(k=>!['rotationId','code'].includes(k)))h.fail(422,'STAFF_MFA_INVALID');
  const candidate=await h.one(db,`SELECT * FROM vertice_staff_mfa_rotations WHERE restaurant_id=? AND staff_id=? AND rotation_id=? AND session_id=? AND expires_at>?`,rid,sid,body.rotationId,session,at);
  if(!candidate)h.fail(409,'STAFF_MFA_ROTATION_CONFLICT');
  let newSecret:string;
  try{newSecret=await openStaffTotp(candidate.new_ciphertext,encryptionKey,rid,sid);}catch{h.fail(503,'STAFF_MFA_NOT_CONFIGURED');}
  const step=await freshStaffTotp(newSecret,body.code,-1,Date.parse(at));
  if(step===null)h.fail(401,'STAFF_MFA_INVALID');
  const nonce=crypto.randomUUID(),recovery=await createStaffRecoveryCodes(rid,sid);
  const proof='EXISTS(SELECT 1 FROM vertice_staff_mfa WHERE restaurant_id=? AND staff_id=? AND proof_nonce=?)',proofArgs=[rid,sid,nonce];
  const rs=await db.batch([
   db.prepare(`UPDATE vertice_staff_mfa SET secret_ciphertext=?,last_step=?,proof_nonce=? WHERE restaurant_id=? AND staff_id=? AND activated_at IS NOT NULL AND secret_ciphertext=?
    AND ${validSession}
    AND EXISTS(SELECT 1 FROM vertice_staff_mfa_rotations c WHERE c.restaurant_id=vertice_staff_mfa.restaurant_id AND c.staff_id=vertice_staff_mfa.staff_id
     AND c.rotation_id=? AND c.session_id=? AND c.expires_at>? AND c.old_ciphertext=vertice_staff_mfa.secret_ciphertext AND c.new_ciphertext=?
     AND ((c.proof_kind='TOTP' AND vertice_staff_mfa.last_step<CAST(c.proof_value AS INTEGER)) OR (c.proof_kind='RECOVERY' AND EXISTS(SELECT 1 FROM vertice_staff_mfa_recovery rc WHERE rc.restaurant_id=c.restaurant_id AND rc.staff_id=c.staff_id AND rc.code_digest=c.proof_value AND rc.used_at IS NULL))))`)
    .bind(candidate.new_ciphertext,step,nonce,rid,sid,candidate.old_ciphertext,...sessionArgs,candidate.rotation_id,session,at,candidate.new_ciphertext),
   db.prepare(`DELETE FROM vertice_staff_mfa_recovery WHERE restaurant_id=? AND staff_id=? AND ${proof}`).bind(rid,sid,...proofArgs),
   ...recovery.digests.map(hash=>db.prepare(`INSERT INTO vertice_staff_mfa_recovery(restaurant_id,staff_id,code_digest) SELECT ?,?,? WHERE ${proof}`).bind(rid,sid,hash,...proofArgs)),
   db.prepare(`UPDATE vertice_staff_sessions SET revoked_at=? WHERE restaurant_id=? AND staff_id=? AND id<>? AND revoked_at IS NULL AND ${proof}`).bind(at,rid,sid,session,...proofArgs),
   db.prepare(`UPDATE vertice_staff_sessions SET mfa_verified_at=? WHERE restaurant_id=? AND staff_id=? AND id=? AND revoked_at IS NULL AND ${proof}`).bind(at,rid,sid,session,...proofArgs),
   db.prepare(`DELETE FROM vertice_staff_mfa_rotations WHERE restaurant_id=? AND staff_id=? AND rotation_id=? AND ${proof}`).bind(rid,sid,candidate.rotation_id,...proofArgs),
   audit('STAFF_MFA_ROTATED',nonce,'factor')
  ]);
  if(!changed(rs[0]))h.fail(409,'STAFF_MFA_ROTATION_CONFLICT');
  h.notifyRevocation?.(rid);
  return h.json({verified:true,recoveryCodes:recovery.codes});
 }
 if(action!=='verify'&&action!=='recover')h.fail(404,'NOT_FOUND');
 await h.throttle(db,'staff-mfa-proof',rid+':'+sid,MFA_MAX_ATTEMPTS,MFA_ATTEMPT_WINDOW_MS);
 if(!factor)h.fail(409,'STAFF_MFA_ENROLLMENT_REQUIRED');
 const body=await h.readBody(req),nonce=crypto.randomUUID();
 const updateSession=(source:'factor'|'recovery')=>db.prepare(`UPDATE vertice_staff_sessions SET mfa_verified_at=?
 WHERE id=? AND restaurant_id=? AND staff_id=? AND revoked_at IS NULL AND expires_at>?
 AND EXISTS(SELECT 1 FROM vertice_staff_mfa${source==='recovery'?'_recovery':''} WHERE restaurant_id=? AND staff_id=? AND proof_nonce=?)`)
 .bind(at,session,rid,sid,at,rid,sid,nonce);
 if(action==='recover'){
  if(!factor.activated_at)h.fail(409,'STAFF_MFA_ENROLLMENT_REQUIRED');
  const hash=await recoveryDigest(rid,sid,body.code);
  if(!hash)h.fail(401,'STAFF_MFA_INVALID');
  const rs=await db.batch([
   db.prepare(`UPDATE vertice_staff_mfa_recovery SET used_at=?,proof_nonce=? WHERE restaurant_id=? AND staff_id=?
    AND code_digest=? AND used_at IS NULL AND ${validSession}`).bind(at,nonce,rid,sid,hash,...sessionArgs),
   updateSession('recovery'),audit('STAFF_MFA_RECOVERY_USED',nonce,'recovery')
  ]);
  if(!changed(rs[0])||!changed(rs[1]))h.fail(401,'STAFF_MFA_INVALID');
  return h.json({verified:true});
 }
 const enrolling=!factor.activated_at;
 if(enrolling&&(factor.enrollment_session_id!==session||factor.enrollment_expires_at<=at))h.fail(409,'STAFF_MFA_ENROLLMENT_REQUIRED');
 let secret:string;
 try{secret=await openStaffTotp(factor.secret_ciphertext,encryptionKey,rid,sid);}catch{h.fail(503,'STAFF_MFA_NOT_CONFIGURED');}
 const step=await freshStaffTotp(secret,body.code,Number(factor.last_step),Date.parse(at));
 if(step===null)h.fail(401,'STAFF_MFA_INVALID');
 const recovery=enrolling?await createStaffRecoveryCodes(rid,sid):null;
 const factorStatement=enrolling
  ?db.prepare(`UPDATE vertice_staff_mfa SET activated_at=?,enrollment_session_id=NULL,enrollment_expires_at=NULL,last_step=?,proof_nonce=?
    WHERE restaurant_id=? AND staff_id=? AND activated_at IS NULL AND enrollment_session_id=? AND enrollment_expires_at>?
    AND secret_ciphertext=? AND last_step<? AND ${validSession}`).bind(at,step,nonce,rid,sid,session,at,factor.secret_ciphertext,step,...sessionArgs)
  :db.prepare(`UPDATE vertice_staff_mfa SET last_step=?,proof_nonce=? WHERE restaurant_id=? AND staff_id=? AND activated_at IS NOT NULL
    AND secret_ciphertext=? AND last_step<? AND ${validSession}`).bind(step,nonce,rid,sid,factor.secret_ciphertext,step,...sessionArgs);
 const rs=await db.batch([
  factorStatement,updateSession('factor'),
  ...(recovery?.digests??[]).map(hash=>db.prepare(`INSERT INTO vertice_staff_mfa_recovery(restaurant_id,staff_id,code_digest)
   SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM vertice_staff_mfa WHERE restaurant_id=? AND staff_id=? AND proof_nonce=?)`)
   .bind(rid,sid,hash,rid,sid,nonce)),
  audit(enrolling?'STAFF_MFA_ENROLLED':'STAFF_MFA_VERIFIED',nonce,'factor')
 ]);
 if(!changed(rs[0])||!changed(rs[1]))h.fail(401,'STAFF_MFA_INVALID');
 return h.json({verified:true,...(recovery?{recoveryCodes:recovery.codes}:{})});
}
