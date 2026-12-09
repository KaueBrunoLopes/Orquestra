import assert from 'node:assert/strict';
import {chromium,webkit,devices} from 'playwright';
const app='http://127.0.0.1:4173',base='/api/v1/public/tags/tag_demo';
const categories=Array.from({length:150},(_,i)=>({id:'cat_'+i,name:'Categoria '+i,position:i}));
const products=Array.from({length:750},(_,i)=>({id:'vmp_'+String(i).padStart(4,'0'),categoryId:'cat_'+Math.floor(i/5),name:i===749?'Café especial único':'Produto '+i,description:'Descrição fictícia de teste',priceCents:1299,photoUrl:null,availability:'AVAILABLE',position:i%5,revision:1,optionGroups:[{id:'group_size_000001',name:'Tamanho',min:1,max:1,options:[{id:'option_large_0001',name:'Grande',extraCents:500,available:true}]}]}));
for(const [label,engine,device] of [['Chromium mobile',chromium,devices['Pixel 7']],['WebKit mobile',webkit,devices['iPhone 13']]]){
 const browser=await engine.launch({headless:true});
 try{
  const context=await browser.newContext({...device,serviceWorkers:'block'}),page=await context.newPage();let writes=0,reads=0;const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname;
   if(u.origin!==app)return route.abort();
   if(!p.startsWith('/api/'))return route.continue();
   const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'cache-control':'no-store'},body:JSON.stringify(data)});
   if(p===base)return json({restaurant:'Restaurante Fictício',logoUrl:null,coverUrl:null,menuUrl:null,table:'07',primaryColor:'#8b0f14',accentColor:'#f4ede4',welcomeMessage:'Bem-vindo',welcomeSubtitle:'',buttonOrder:['MENU','WAITER','QUICK','BILL'],nativeMenuEnabled:true,quickItems:[],guestInfo:{wifi:null,hours:null,accessibility:null,notice:null,social:{}}});
   if(p===base+'/open')return json({ok:true});
   if(p.endsWith('/requests'))return json({requests:[],tablePending:{WAITER:false,BILL:false}});
   if(p.endsWith('/quick-requests'))return json({requests:[],pendingItems:[]});
   if(p.endsWith('/menu-view'))return json({recorded:true});
   if(p.endsWith('/vertice/menu')){reads++;await new Promise(r=>setTimeout(r,350));return json({categories,products});}
   if(p.endsWith('/vertice/orders/context'))return json({expectedVersion:0,occupancyRef:'b'.repeat(64),csrfToken:'a'.repeat(64)});
   if(p.endsWith('/rounds'))writes++;
   return json({error:{code:'NOT_AVAILABLE'}},404);
  });
  await page.goto(app+'/t/tag_demo');
  const start=Date.now();await page.locator('button[data-action="menu"]').click();
  const dialog=page.getByRole('dialog',{name:'Explore o cardápio'});
  await dialog.getByRole('button',{name:'Ver detalhes de Café especial único',exact:true}).waitFor({state:'attached'});
  const loadMs=Date.now()-start;assert.equal(await dialog.locator('.vm-product-main').count(),750);
  await dialog.getByRole('button',{name:'Buscar produtos',exact:true}).click();
  const t=Date.now();await dialog.getByRole('searchbox',{name:'Buscar no cardápio'}).fill('cafe especial unico');
  await dialog.getByText('1 produto(s) encontrado(s)',{exact:true}).waitFor();
  const searchMs=Date.now()-t;assert.equal(await dialog.locator('.vm-product-main').count(),1);
  await dialog.getByRole('button',{name:'Ver detalhes de Café especial único',exact:true}).click();
  await dialog.getByRole('checkbox',{name:/Grande/}).check();
  await dialog.getByRole('button',{name:/Adicionar à sacola/}).click();
  await dialog.getByRole('button',{name:'Abrir sacola'}).click();
  await dialog.getByText('Tamanho: Grande',{exact:true}).waitFor();
  assert.equal(writes,0);assert.equal(reads,1);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({test:'MENU-P5 large catalog',profile:label,products:750,categories:150,fixtureDelayMs:350,loadMs,searchMs,payloadBytes:Buffer.byteLength(JSON.stringify({categories,products}))}));
  await context.close();
 }finally{await browser.close();}
}
