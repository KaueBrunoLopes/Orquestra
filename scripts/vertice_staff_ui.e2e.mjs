import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 let paired=false,logged=false,loginAttempts=0;
 const requests=[];
 await page.route('**/api/v1/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname,method=req.method();
  requests.push([method,path]);
  const respond=(status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  const denied=()=>respond(401,{error:{code:'STAFF_AUTH_REQUIRED',message:'Acesso necessário'}});
  if(path.endsWith('/staff/me'))return logged?respond(200,{staffId:'vst_test',displayName:'Operador teste',role:'WAITER',expiresAt:new Date(Date.now()+3600000).toISOString(),modules:{menu:true,orders:true,kds:true,billing:true,manualPrint:true},csrfToken:'a'.repeat(64)}):denied();
  if(path.endsWith('/staff/roster'))return paired?respond(200,{staff:[{id:'vst_test',displayName:'Operador teste',role:'WAITER'}]}):denied();
  if(path.endsWith('/devices/pair')&&method==='POST'){
   assert.deepEqual(req.postDataJSON(),{restaurantSlug:'teste',code:'ABC123'});paired=true;return respond(201,{deviceId:'vsd_test'});
  }
  if(path.endsWith('/staff/login')&&method==='POST'){
   loginAttempts++;assert.equal(req.postDataJSON().staffId,'vst_test');
   if(loginAttempts===1)return respond(423,{error:{code:'STAFF_PIN_LOCKED'}});
   logged=true;return respond(201,{expiresAt:new Date(Date.now()+3600000).toISOString()});
  }
  if(path.endsWith('/staff/logout')&&method==='POST'){assert.equal(req.headers()['x-csrf-token'],'a'.repeat(64));logged=false;return route.fulfill({status:204});}
  return respond(404,{error:{code:'NOT_FOUND'}});
 });
 await page.goto('http://127.0.0.1:4173/equipe');
 await page.getByRole('heading',{name:'Autorizar aparelho'}).waitFor();
 await page.getByLabel('Identificador do restaurante').fill('teste');
 await page.getByLabel('Código de pareamento').fill('ABC123');
 await page.getByRole('button',{name:'Autorizar aparelho'}).click();
 await page.getByRole('heading',{name:'Iniciar turno'}).waitFor();
 await page.getByRole('group',{name:'Funcionário'}).getByRole('button',{name:/Operador teste/}).click();
 // Teclado numérico grande (UX7): digita, apaga e limpa sem abrir o teclado do celular.
 for(const d of ['1','2','9'])await page.locator('.staff-keypad').getByRole('button',{name:d,exact:true,includeHidden:true}).click();
 await page.locator('.staff-keypad').getByRole('button',{name:'Apagar',includeHidden:true}).click();
 assert.equal(await page.getByLabel('PIN',{exact:true}).inputValue(),'12');
 await page.locator('.staff-keypad').getByRole('button',{name:'Limpar',includeHidden:true}).click();
 await page.getByLabel('PIN',{exact:true}).fill('123456');
 await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await page.getByRole('alert').getByText('PIN temporariamente bloqueado.',{exact:false}).waitFor();
 assert.equal(await page.getByLabel('PIN',{exact:true}).inputValue(),'');
 await page.getByLabel('PIN',{exact:true}).fill('654321');
 await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await page.getByRole('heading',{name:'Olá, Operador teste'}).waitFor();
 await page.reload();
 await page.getByRole('heading',{name:'Olá, Operador teste'}).waitFor();
 await page.getByRole('button',{name:'Encerrar turno'}).click();
 await page.getByRole('heading',{name:'Iniciar turno'}).waitFor();
 assert.equal(await page.getByLabel('PIN',{exact:true}).inputValue(),'');
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 assert.equal(loginAttempts,2);
 assert(requests.every(([,p])=>p.startsWith('/api/v1/vertice/')));
 console.log('P2-B: pareamento, PIN bloqueado, sessao, recarga, logout e armazenamento: OK (API simulada).');
}finally{await browser.close();}
