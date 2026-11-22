import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {evaluateLaunch,REQUIRED_GATES,safeReport} from './release_gate42d.mjs';
const manifest=JSON.parse(readFileSync(new URL('../ops/launch-evidence42d.json',import.meta.url),'utf8'));

test('4.2-D: liberação comercial continua bloqueada mesmo com CI e Time Travel verdes',()=>{
 const actual=evaluateLaunch(manifest);
 assert.equal(actual.ready,false);
 assert.equal(actual.total,15);
 assert.equal(actual.approved,3);
 assert.equal(actual.blockers.length,13);
 assert.match(safeReport(actual),/BLOQUEADO PARA LANÇAMENTO/);
 assert.equal(manifest.activePlan,'free');
 assert.equal(manifest.productionBranch,'main');
 assert.equal(manifest.releaseApproved,false);
 for(const name of REQUIRED_GATES){
  const record=manifest.launchGates[name];
  assert.equal(actual.blockers.includes(name),record.approved!==true,'Gate incorreto: '+name);
 }
});

test('4.2-D: evidencia sintética, relato e bookmark não aprovam automaticamente outros P0',()=>{
 const x=structuredClone(manifest);
 for(const record of Object.values(x.evidence))
  assert.match(record.status,/^(passed_remote_edge|passed_user_reported|passed_synthetic|passed_remote_readonly|not_verified)$/);
 assert.ok(x.evidence.R03_d1_time_travel_readonly);
 assert.equal(x.evidence.R05_account_daily_capacity.classification,'BELOW_70');
 assert.equal(x.evidence.R06_access_app_configuration.status,'not_verified');
 assert.equal(x.evidence.R06_waf_configuration.status,'not_verified');
 assert.equal(x.launchGates.d1_remote_restore_in_isolated_fixture.approved,false);
 assert.equal(x.launchGates.customer_identity_privacy_signoff.approved,true);
 assert.equal(x.launchGates.customer_identity_privacy_signoff.evidenceLevel,'owner_attestation');
 assert.match(x.launchGates.customer_identity_privacy_signoff.evidence,/github\.com\/KaueBrunoLopes\/Orquestra\/pull\/95#issuecomment-/);
 assert.equal(x.launchGates.customer_identity_e2e_homolog_acceptance.approved,false);
 assert.equal(x.launchGates.websocket_remote_reconnect_and_revocation.approved,false);
 assert.equal(evaluateLaunch(x).ready,false);
});

test('4.2-D: gate exige aprovação explícita E evidência para todos os riscos críticos',()=>{
 const x=structuredClone(manifest);
 for(const [name,r] of Object.entries(x.launchGates)){
  assert.ok(REQUIRED_GATES.includes(name));
  r.approved=true;r.evidence='https://github.com/fictional/assessment/'+name;
 }
 assert.equal(evaluateLaunch(x).ready,false,'sem aceite final do titular nunca liberar');
 x.releaseApproved=true;
 assert.equal(evaluateLaunch(x).ready,true);
 x.launchGates.contracts_retention_backup_and_incident_terms.evidence=null;
 assert.equal(evaluateLaunch(x).ready,false);
 x.launchGates.contracts_retention_backup_and_incident_terms.evidence='https://docs.invalid/approved';
 x.activePlan='paid';
 assert.equal(evaluateLaunch(x).ready,false,'o plano pago não pode ser assumido');
});

test('4.2-D: manifesto inválido e mudança de branch não podem gerar status ready',()=>{
 const x=structuredClone(manifest);x.environment='production';x.productionBranch='main';
 assert.ok(evaluateLaunch(x).blockers.includes('ENVIRONMENT_OR_BRANCH_MISMATCH'));
 assert.equal(evaluateLaunch(null).ready,false);
});

test('4.2-D: LGPD e NFC físico atestados pelo proprietário sem liberar contratos, backups ou onboarding',()=>{
 const result=evaluateLaunch(manifest);
 assert.equal(manifest.launchGates.lgpd_owner_signoff.approved,true);
 assert.equal(manifest.launchGates.customer_identity_privacy_signoff.approved,true);
 assert.equal(manifest.launchGates.customer_identity_privacy_signoff.evidenceLevel,'owner_attestation');
 assert.equal(manifest.launchGates.customer_identity_e2e_homolog_acceptance.approved,false);
 assert.equal(manifest.launchGates.physical_nfc_field_validation.approved,true);
 assert.equal(manifest.launchGates.lgpd_owner_signoff.evidenceLevel,'owner_attestation');
 assert.equal(manifest.launchGates.physical_nfc_field_validation.evidenceLevel,'owner_attestation');
 assert.equal(manifest.evidence.R07_lgpd_owner_approval.status,'passed_user_reported');
 assert.equal(manifest.evidence.R07_physical_nfc_owner_approval.status,'passed_user_reported');
 assert.equal(manifest.launchGates.contracts_retention_backup_and_incident_terms.approved,false);
 assert.equal(manifest.launchGates.commercial_onboarding_and_support.approved,false);
 assert.ok(result.blockers.includes('contracts_retention_backup_and_incident_terms'));
 assert.ok(result.blockers.includes('commercial_onboarding_and_support'));
 assert.equal(result.approved,3);
 assert.equal(result.ready,false);
});
