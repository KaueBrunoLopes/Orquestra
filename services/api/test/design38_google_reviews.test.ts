import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {eligibleAfterBillClose,EMPTY_GOOGLE_REVIEW,normalizeGoogleReviewSettings,parseGoogleReviewSettings,REVIEW_INVITE_WINDOW_MS,safeGoogleReviewUrl} from '../src/googleReview.ts';

const api=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
const client=readFileSync(new URL('../../../apps/web/src/cliente/Cliente.tsx',import.meta.url),'utf8');
const rest=readFileSync(new URL('../../../apps/web/src/restaurante/Restaurante.tsx',import.meta.url),'utf8');
const editor=readFileSync(new URL('../../../apps/web/src/restaurante/GoogleReviewEditor.tsx',import.meta.url),'utf8');
const farewell=readFileSync(new URL('../../../apps/web/src/cliente/BillThankYou.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../../apps/web/src/style.css',import.meta.url),'utf8');

test('3.8-C: convite inicia oculto e só permite link oficial Google HTTPS',()=>{
 assert.deepEqual(parseGoogleReviewSettings(null,null),EMPTY_GOOGLE_REVIEW);
 assert.deepEqual(parseGoogleReviewSettings(0,''),EMPTY_GOOGLE_REVIEW);
 assert.equal(normalizeGoogleReviewSettings({enabled:true,url:''}),null);
 assert.equal(normalizeGoogleReviewSettings({enabled:'true',url:'https://g.page/r/abc/review'}),null);
 const valid=[
  'https://g.page/r/CeeAA_ABba1/review',
  'https://search.google.com/local/writereview?placeid=ChIJExample',
  'https://www.google.com/maps/place/Exemplo/@-23,-46,15z',
  'https://maps.google.com/maps?cid=123'
 ];
 for(const url of valid){
  assert.ok(safeGoogleReviewUrl(url),url);
  assert.deepEqual(normalizeGoogleReviewSettings({enabled:true,url}),{enabled:true,url});
 }
 const invalid=[
  'javascript:alert(1)','http://g.page/r/abc/review','https://g.page.evil.com/r/abc/review',
  'https://google.com.evil.com/maps','https://g.page/r/abc','https://search.google.com/evil',
  'https://search.google.com/local/writereview','https://www.google.com/url?q=https://evil.com',
  'https://www.google.com/maps?redirect=https://evil.com','https://google.com@evil.com/maps',
  'https://foo:secret@g.page/r/abc/review','https://g.page:8443/r/abc/review',
  'https://g.page/r/abc/review#fragment',' https://g.page/r/abc/review',
  'https://www.google.com/maps?next=https://evil.com'
 ];
 for(const url of invalid)assert.equal(safeGoogleReviewUrl(url),false,url);
 assert.equal(normalizeGoogleReviewSettings({enabled:false,url:'https://evil.com'}),null);
});

test('3.8-C: elegibilidade apenas após conta finalizada e sessão revogada, por 30 minutos',()=>{
 const closed='2026-11-21T14:00:00.000Z',revoked='2026-11-21T14:00:00.000Z',base=Date.parse(closed);
 assert.equal(REVIEW_INVITE_WINDOW_MS,30*60*1000);
 assert.equal(eligibleAfterBillClose(closed,'BILL_COMPLETED',revoked,base+1000),true);
 assert.equal(eligibleAfterBillClose(closed,'BILL_COMPLETED',revoked,base+REVIEW_INVITE_WINDOW_MS),true);
 assert.equal(eligibleAfterBillClose(closed,'BILL_COMPLETED',revoked,base+REVIEW_INVITE_WINDOW_MS+1),false);
 assert.equal(eligibleAfterBillClose(closed,'BILL_COMPLETED',revoked,base-100),false);
 assert.equal(eligibleAfterBillClose(closed,'TABLE_MANUALLY_RELEASED',revoked,base+1000),false);
 assert.equal(eligibleAfterBillClose(closed,'BILL_COMPLETED',null,base+1000),false);
 assert.equal(eligibleAfterBillClose(null,'BILL_COMPLETED',revoked,base+1000),false);
 assert.equal(eligibleAfterBillClose(closed,'BILL_COMPLETED','2026-11-21T13:00:00Z',base+1000),false);
});

test('3.8-C: GET público de tags não publica o link; só sessão encerrada pode recebê-lo',()=>{
 const publicInfo=api.slice(api.indexOf("if(m==='GET'&&matched){"),api.indexOf('// 3.8-C: somente a sessão REVOGADA'));
 assert.doesNotMatch(publicInfo,/review_url|reviewUrl|googleReview/);
 const afterStart=api.indexOf('// 3.8-C: somente a sessão REVOGADA');
 const afterEnd=api.indexOf('return json({eligible:settings.enabled,reviewUrl:settings.enabled?settings.url:null});',afterStart);
 assert.ok(afterStart>0&&afterEnd>afterStart);
 const afterVisit=api.slice(afterStart,afterEnd+95);
 assert.match(api,/\/after-visit\$\/\);/);
 assert.match(afterVisit,/cookies\(req\)\.tooru_client/);
 assert.match(afterVisit,/cs\.token_digest=\?/);
 assert.match(afterVisit,/n\.public_tag_id=\?/);
 assert.match(afterVisit,/n\.id=cs\.nfc_tag_id/);
 assert.match(afterVisit,/bill\.type='BILL' AND bill\.status='ATTENDED'/);
 assert.match(afterVisit,/eligibleAfterBillClose\(row\.closed_at,row\.close_reason,row\.revoked_at\)/);
 assert.match(afterVisit,/LEFT JOIN restaurant_google_review_settings gr ON gr.restaurant_id=cs.restaurant_id/);
 assert.doesNotMatch(afterVisit,/\b(clientAuth|\/open|INSERT INTO client_sessions)\b/);
 assert.match(api,/if\(row\.revoked_at\|\|row\.closed_at/);
});

test('3.8-C: GET e PUT exigem sessão do restaurante, tenant e versão atômica',()=>{
 assert.match(api,/if\(m==='GET'&&p==='\/api\/v1\/restaurant\/google-review'\)/);
 assert.match(api,/if\(m==='PUT'&&p==='\/api\/v1\/restaurant\/google-review'\)/);
 assert.match(api,/normalizeGoogleReviewSettings\(body\.settings\)/);
 assert.match(api,/await restaurantAuth\(req,db\)/);
 assert.match(api,/WHERE restaurant_google_review_settings\.version=\?/);
 assert.match(api,/if\(changes\(result\)!==1\)fail\(409,'GOOGLE_REVIEW_CONFLICT'\)/);
 assert.match(api,/throttle\(db,'google-review-update'/);
 assert.match(api,/GOOGLE_REVIEW_UPDATED/);
 assert.match(api,/JSON\.stringify\(\{enabled:settings.enabled,version:updated\?\.version\}\)/);
});

test('3.8-C2: GET autenticado só libera link após BILL da própria participação',()=>{
 const start=api.indexOf("if(m==='GET'&&scopedRequests)");
 const end=api.indexOf("if(m==='POST'&&scopedRequests)",start);
 assert.ok(start>0&&end>start);
 const own=api.slice(start,end);
 assert.match(own,/clientAuth\(req,db,scopedRequests\[1\]\)/);
 assert.match(own,/JOIN request_participants p ON p.request_id=r.id AND p.restaurant_id=r.restaurant_id/);
 assert.match(own,/WHERE p.client_session_id=\? AND r.restaurant_id=\?/);
 assert.match(own,/rows.some\(r=>r.type==='BILL'&&\(r.status==='PENDING'\|\|r.status==='ATTENDED'\)\)/);
 assert.match(own,/restaurant_google_review_settings WHERE restaurant_id=\?/);
 assert.match(own,/parseGoogleReviewSettings\(review\?\.enabled,review\?\.review_url\)/);
 assert.match(own,/return json\(\{requests:rows,tablePending,tableWaiterPending:tablePending.WAITER,reviewUrl,survey\}\)/);
 assert.doesNotMatch(own,/\/open|INSERT INTO|UPDATE /);
});

test('3.8-C2: transição animada só após POST positivo de BILL, sem fechar a mesa',()=>{
 const requestStart=client.indexOf('async function request(type:ServiceType)');
 const requestEnd=client.indexOf('async function requestQuick',requestStart);
 assert.ok(requestStart>0&&requestEnd>requestStart);
 const requestCode=client.slice(requestStart,requestEnd);
 assert.ok(requestCode.indexOf('await post<')<requestCode.indexOf("if(type==='BILL')"));
 assert.match(requestCode,/if\(type==='BILL'\)\{/);
 // A tela só abre após a consulta autenticada trazer o status e o link juntos.
 assert.doesNotMatch(requestCode,/setBillThankYouOpen\(true\)/);
 assert.doesNotMatch(requestCode,/void load\(\)/);
 assert.match(requestCode,/if\(type==='BILL'\)\{[\s\S]*?await load\(\);/);
 assert.match(requestCode,/else await load\(\)/);
 assert.match(client,/billThankYouOpen\?<BillThankYou/);
 assert.match(client,/billThanksDismissed\.current=true;setBillThankYouOpen\(false\)/);
 assert.match(client,/ownsPendingBill=Array.isArray\(result.requests\)/);
 assert.match(client,/if\(ownsPendingBill&&!billThanksDismissed.current\)setBillThankYouOpen\(true\)/);
 assert.match(client,/!closed&&!billThankYouOpen&&<section className="client-experience-intro"/);
 assert.match(client,/Rever agradecimento e avaliação/);
 assert.match(client,/sessionGeneration\.current\+\+;identityChecked\.current=false;setIdentityOpen\(false\);setIdentityNotice\(''\);reviewLookupVersion\.current\+\+;setReviewUrl\(null\);billThanksDismissed\.current=false;setBillThankYouOpen\(false\)/);
});

test('3.8-C2: entrada única do agradecimento e do convite Google, sem atraso em cascata',()=>{
 const readStart=client.indexOf('async function load(){');
 const readEnd=client.indexOf('useEffect(()=>{\n  if(started.current)',readStart);
 assert.ok(readStart>=0&&readEnd>readStart);
 const read=client.slice(readStart,readEnd);
 const linkIndex=read.indexOf('setReviewUrl(ownsPendingBill&&result.reviewUrl');
 const openIndex=read.indexOf('if(ownsPendingBill&&!billThanksDismissed.current)setBillThankYouOpen(true)');
 assert.ok(linkIndex>0&&openIndex>linkIndex,'link validado antes da entrada animada');
 const farewell=css.slice(css.indexOf('.client-experience .client-farewell-review{'),css.indexOf('.client-experience .client-farewell-review-icon{'));
 assert.ok(farewell.includes('animation:none'),'cartão sem atraso próprio');
 assert.doesNotMatch(farewell,/animation:orqFarewellReview|\.18s\s+both/);
 assert.match(css,/\.client-experience \.client-farewell\{[\s\S]*?animation:orqFarewellEnter/);
});

test('3.8-C2: agradecimento acessível e avaliação voluntária sem confirmação falsa de pagamento',()=>{
 assert.match(client,/closed\?<BillThankYou restaurantName=\{restaurantName\} reviewUrl=\{reviewUrl\} completed/);
 assert.match(client,/loadAfterVisit\(\)/);
 assert.match(client,/reviewLookupVersion\.current/);
 assert.match(client,/eligible:boolean;reviewUrl:string\|null/);
 assert.match(client,/safeGoogleReviewUrl\(result\.reviewUrl\)/);
 assert.match(farewell,/aria-labelledby="client-farewell-title"/);
 assert.match(farewell,/role="status"/);
 assert.match(farewell,/completed\?'Atendimento concluído':'Sua conta foi solicitada!'/);
 assert.match(farewell,/reviewUrl&&<div className="client-farewell-review"/);
 assert.match(farewell,/target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"/);
 assert.match(farewell,/Avaliar no Google/);
 assert.match(farewell,/A avaliação é opcional e acontece diretamente no Google/);
 assert.match(farewell,/Voltar às opções de atendimento/);
 assert.match(farewell,/Agradecemos por escolher/);
 assert.doesNotMatch(farewell,/paga|pagamento confirmado|quitada/i);
 assert.match(client,/closedRef\.current/);
 assert.match(client,/if\(action==='BILL'\)return/);
 assert.match(client,/if\(action==='WAITER'\)return/);
 assert.match(client,/buttonOrder\.map\(action=>/);
 assert.match(css,/@keyframes orqFarewellEnter/);
 assert.match(css,/prefers-reduced-motion:reduce/);
});

test('3.8-C: painel permite ativar/desativar e editar link, com conflito e guarda de saída',()=>{
 assert.match(rest,/GoogleReviewEditor onDirtyChange=\{setGoogleReviewDirty\}/);
 assert.match(rest,/nfcOrderDirty\|\|googleReviewDirty/);
 assert.match(editor,/\/restaurant\/google-review/);
 assert.match(editor,/GOOGLE_REVIEW_CONFLICT/);
 assert.match(editor,/body:JSON\.stringify\(\{version,settings:draft\}\)/);
 assert.match(editor,/window\.addEventListener\('beforeunload'/);
 assert.match(editor,/safeGoogleReviewUrl\(draft.url\)/);
 assert.match(css,/client-after-visit-link/);
 assert.match(css,/restaurant-google-review-panel/);
});
