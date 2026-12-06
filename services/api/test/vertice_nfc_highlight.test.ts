import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeQuickCatalog,publicQuickItems} from '../src/quickCatalog.ts';
import {emptyGuestContent,normalizeGuestContent,publicGuestInfo} from '../src/guestContent.ts';

// Pedido do proprietário (06/12/2026): "Destaque da casa" e solicitação rápida como botão próprio no NFC.
test('Destaque da casa: opcional, validado e só público quando ligado',()=>{
 const base=emptyGuestContent();
 assert.deepEqual(normalizeGuestContent(base),base,'conteúdo antigo, sem destaque, continua válido');
 assert.equal(publicGuestInfo(base).highlight,undefined);
 const on=normalizeGuestContent({...base,highlight:{enabled:true,title:' Experimente nosso combo especial ',subtitle:'Burger + fritas + bebida'}});
 assert.deepEqual(on?.highlight,{enabled:true,title:'Experimente nosso combo especial',subtitle:'Burger + fritas + bebida'});
 assert.deepEqual(publicGuestInfo(on!).highlight,{title:'Experimente nosso combo especial',subtitle:'Burger + fritas + bebida'});
 const off=normalizeGuestContent({...base,highlight:{enabled:false,title:'Guardado',subtitle:''}});
 assert.equal(publicGuestInfo(off!).highlight,undefined,'desligado não aparece, mas o texto fica guardado');
 for(const bad of [{enabled:true,title:'',subtitle:''},{enabled:true,title:'x'.repeat(61),subtitle:''},{enabled:true,title:'Oferta',subtitle:'y'.repeat(121)},{enabled:true,title:'<b>Oferta</b>',subtitle:''},{enabled:'sim',title:'Oferta',subtitle:''}])
  assert.equal(normalizeGuestContent({...base,highlight:bad}),null,JSON.stringify(bad));
});
test('Solicitação rápida em destaque vira botão próprio; só itens ligados são públicos',()=>{
 const items=normalizeQuickCatalog([{id:'qi_drink',label:'Pedir mais uma bebida',enabled:true,featured:true},{id:'qi_water',label:'Água',enabled:true},{id:'qi_ice',label:'Gelo',enabled:false,featured:true}]);
 assert.deepEqual(items,[{id:'qi_drink',label:'Pedir mais uma bebida',enabled:true,featured:true},{id:'qi_water',label:'Água',enabled:true},{id:'qi_ice',label:'Gelo',enabled:false,featured:true}]);
 assert.deepEqual(publicQuickItems(items!),[{id:'qi_drink',label:'Pedir mais uma bebida',featured:true},{id:'qi_water',label:'Água'}]);
 assert.equal(normalizeQuickCatalog([{id:'qi_drink',label:'Bebida',enabled:true,featured:'sim'}]),null);
});
test('Destaque da casa: foto opcional por link HTTPS seguro',()=>{
 const base=emptyGuestContent(),h={enabled:true,title:'Combo especial',subtitle:''};
 const photo='https://imagens.example/combo.jpg';
 const withPhoto=normalizeGuestContent({...base,highlight:{...h,photoUrl:` ${photo} `}});
 assert.equal(withPhoto?.highlight?.photoUrl,photo);
 assert.equal(publicGuestInfo(withPhoto!).highlight?.photoUrl,photo);
 const empty=normalizeGuestContent({...base,highlight:{...h,photoUrl:''}});
 assert.equal(empty?.highlight?.photoUrl,undefined,'campo vazio = sem foto');
 assert.equal(publicGuestInfo(empty!).highlight?.photoUrl,undefined);
 for(const bad of ['http://imagens.example/a.jpg','javascript:alert(1)','https://localhost/a.jpg','https://user:x@imagens.example/a.jpg','https://imagens.example/a b.jpg','https://imagens.example/'+'a'.repeat(500),42])
  assert.equal(normalizeGuestContent({...base,highlight:{...h,photoUrl:bad}}),null,String(bad));
 const off=normalizeGuestContent({...base,highlight:{...h,enabled:false,photoUrl:photo}});
 assert.equal(publicGuestInfo(off!).highlight,undefined,'desligado não mostra a foto');
});
test('Botão próprio: opções validadas e só públicas no botão próprio',async()=>{
 const {quickRequestTarget}=await import('../src/quickCatalog.ts');
 const ok=normalizeQuickCatalog([{id:'qi_drink',label:'Pedir mais uma bebida',enabled:true,featured:true,options:[' Cerveja ','Refrigerante']},{id:'qi_water',label:'Água',enabled:true,options:['Com gás']},{id:'qi_ice',label:'Gelo',enabled:true,featured:true,options:[]}]);
 assert.deepEqual(ok,[{id:'qi_drink',label:'Pedir mais uma bebida',enabled:true,featured:true,options:['Cerveja','Refrigerante']},{id:'qi_water',label:'Água',enabled:true,options:['Com gás']},{id:'qi_ice',label:'Gelo',enabled:true,featured:true}]);
 assert.deepEqual(publicQuickItems(ok!),[{id:'qi_drink',label:'Pedir mais uma bebida',featured:true,options:['Cerveja','Refrigerante']},{id:'qi_water',label:'Água'},{id:'qi_ice',label:'Gelo',featured:true}]);
 for(const options of [['Cerveja','cerveja'],['x'],['y'.repeat(31)],['<b>'],Array.from({length:11},(_,i)=>'Opção '+i),'Cerveja',[1]])
  assert.equal(normalizeQuickCatalog([{id:'qi_drink',label:'Bebida',enabled:true,featured:true,options}]),null,JSON.stringify(options));
 assert.deepEqual(quickRequestTarget(ok![0],'refrigerante'),{itemId:'qi_drink.o2',label:'Pedir mais uma bebida: Refrigerante',option:'Refrigerante',optionIndex:1,sub:null});
 assert.equal(quickRequestTarget(ok![0],undefined),null,'botão com opções exige escolha');
 assert.deepEqual(quickRequestTarget(ok![1],undefined),{itemId:'qi_water',label:'Água',option:null,optionIndex:null,sub:null},'opções fora do botão próprio são ignoradas');
 assert.equal(quickRequestTarget(ok![1],'Com gás'),null);
});
test('Wi-Fi: senha opcional da rede de visitantes, pública só quando o Wi-Fi está ligado',()=>{
 const base=emptyGuestContent();
 const on=normalizeGuestContent({...base,wifi:{enabled:true,ssid:'Visitantes',note:'',password:' bemvindo2026 '}});
 assert.deepEqual(on?.wifi,{enabled:true,ssid:'Visitantes',note:'',password:'bemvindo2026'});
 assert.deepEqual(publicGuestInfo(on!).wifi,{ssid:'Visitantes',note:'',password:'bemvindo2026'});
 const none=normalizeGuestContent({...base,wifi:{enabled:true,ssid:'Visitantes',note:'',password:''}});
 assert.deepEqual(publicGuestInfo(none!).wifi,{ssid:'Visitantes',note:''},'sem senha, campo ausente');
 const off=normalizeGuestContent({...base,wifi:{enabled:false,ssid:'Visitantes',note:'',password:'segredo123'}});
 assert.equal(publicGuestInfo(off!).wifi,null,'desligado não publica a senha');
 for(const bad of ['x'.repeat(64),42,'a\u0007b'])assert.equal(normalizeGuestContent({...base,wifi:{enabled:true,ssid:'Visitantes',note:'',password:bad}}),null,String(bad));
});
