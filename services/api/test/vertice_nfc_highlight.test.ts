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
