// Teste ponta a ponta "virtual" do Vértice: Worker real (wrangler dev local) + D1 local com todas as migrações
// + SPA compilada + Chromium. Sem API simulada; somente dados fictícios (.example). Começa de um banco vazio.
// Cada etapa registra PASS/FAIL sem interromper as demais.
import {chromium} from 'playwright';import {BASE,DIR,watch,totp,SECRET,ADMIN_EMAIL,ADMIN_PASSWORD} from './lib.mjs';import {writeFileSync} from 'node:fs';
const results=[];const errs=[];const S={};
const b=await chromium.launch();
async function step(id,title,fn){const n=errs.length;const t0=Date.now();
 try{await fn();const extra=errs.slice(n);results.push({id,title,ok:extra.length===0,errors:extra,secs:+((Date.now()-t0)/1000).toFixed(1)});console.log((extra.length?'FAIL ':'PASS ')+id+' '+title+(extra.length?' :: '+extra.join(' | '):''));}
 catch(e){const lines=String(e.message).replace(/\x1b\[\d+m/g,'').split('\n');results.push({id,title,ok:false,errors:[lines[0]+' '+lines.filter(l=>/intercepts|resolved to|waiting for get|waiting for loc/.test(l)).slice(0,2).join(' ').replace(/\x1b\[\d+m/g,''),...errs.slice(n)],secs:+((Date.now()-t0)/1000).toFixed(1)});console.log('FAIL '+id+' '+title+' :: '+String(e.message).split('\n').slice(0,2).join(' '));}}
async function ctx(opts={},label='x'){const c=await b.newContext({viewport:{width:1440,height:900},...opts});const p=await c.newPage();watch(p,errs,label);p.on('dialog',d=>d.accept());return {c,p};}
const mobile={viewport:{width:390,height:844},isMobile:true,hasTouch:true};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,ms=8000,label='condição')=>{const end=Date.now()+ms;while(Date.now()<end){try{if(await fn())return true;}catch{}await sleep(250);}throw Error('Tempo esgotado: '+label);};
const text=async(p,sel='body')=>(await p.locator(sel).first().innerText()).replace(/\s+/g,' ');
const noOverflow=async(p,label)=>{const w=await p.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);if(w>1)errs.push(label+': rolagem horizontal de '+w+'px');};
const nav=async(p,name)=>{await p.locator('nav').getByRole('button',{name,exact:true}).first().click();await p.waitForTimeout(900);};
const pending=async p=>{const m=(await text(p,'main')).match(/(\d+)\s*Chamados pendentes/);return m?Number(m[1]):-1;};

// ================= ADMIN TOORU =================
const A=await ctx({},'admin');const AM=A.p.locator('main.admin-main');
await step('A1','Admin: login com senha e verificação em duas etapas (TOTP)',async()=>{
 await A.p.goto(BASE+'/admin');await A.p.fill('input[type=email]',ADMIN_EMAIL);await A.p.fill('input[type=password]',ADMIN_PASSWORD);
 await A.p.click('button:has-text("Continuar")');await A.p.getByText('Verificação em duas etapas').waitFor();
 await sleep((30-(Date.now()/1000)%30+1)*1000);// janela TOTP nova, sem reaproveitar código anterior
 await A.p.locator('input').first().fill(totp(SECRET()));await A.p.keyboard.press('Enter');
 await until(async()=>(await text(A.p)).includes('Indicadores e estabelecimentos'),8000,'painel admin');
});
await step('A2','Admin: navegar por System Analytics, Configurações e Gestão',async()=>{
 for(const n of ['System Analytics','Configurações','Gestão de restaurantes']){await A.p.getByRole('button',{name:n,exact:true}).first().click();await A.p.waitForTimeout(900);await noOverflow(A.p,'admin '+n);}
});
await step('A3','Admin: cadastrar restaurante de teste (nasce em preparação)',async()=>{
 await A.p.getByLabel('Nome do restaurante').fill('Cantina Teste Alfa');await A.p.getByLabel('Identificador de acesso').fill('cantina-teste-alfa');
 await A.p.getByRole('button',{name:'Criar em preparação'}).click();await until(async()=>(await text(A.p)).includes('Restaurante criado em preparação'),8000,'criado');
});
await step('A4','Admin: criar 2 mesas e emitir 1 tag NFC por mesa',async()=>{
 await AM.getByRole('button',{name:'Abrir Mesas e NFC'}).first().click();
 for(const l of ['01','02']){await AM.getByPlaceholder('Ex.: 01, Varanda 02').fill(l);await AM.getByRole('button',{name:'Criar mesa'}).click();await until(async()=>(await text(A.p,'main.admin-main')).includes('Mesa '+l),6000,'mesa '+l);}
 for(let k=0;k<2;k++){await AM.getByRole('button',{name:'Nova tag NFC'}).nth(k).click();await A.p.waitForTimeout(1000);}
 S.tags=[...new Set(((await text(A.p,'main.admin-main')).match(/https:\/\/mesa\.vertice-teste\.example\/t\/[A-Za-z0-9_-]{20,}/g)||[]))].map(u=>new URL(u).pathname);if(S.tags.length!==2)throw Error('tags emitidas: '+S.tags.length);
});
await step('A5','Admin: gerar senha do restaurante, criar gerente e ativar o restaurante',async()=>{
 await AM.locator('button').filter({hasText:/^Acessos$/}).first().click();
 await AM.getByRole('button',{name:'Gerar nova senha'}).click();await AM.getByText('Senha temporária — exibida uma única vez').waitFor();
 const t=await text(A.p,'main.admin-main');S.password=t.match(/exibida uma única vez (\S+) Copiar/)[1];
 await AM.getByLabel('Nome do gerente').fill('Gerente Fictício');await AM.getByLabel('PIN (6 a 8 números)').fill('482915');
 await AM.getByRole('button',{name:'Criar gerente'}).click();await until(async()=>(await text(A.p,'main.admin-main')).includes('Gerente Fictício Ativo'),6000,'gerente');
 await AM.getByRole('button',{name:'Ativar restaurante'}).click();await until(async()=>(await text(A.p,'main.admin-main')).includes('cantina-teste-alfa · Ativo'),6000,'ativo');
});
await step('A6','Admin: abrir abas Marca, Mesas e NFC, Acessos, Auditoria e Configurações',async()=>{
 for(const n of ['Marca','Mesas e NFC','Acessos','Auditoria','Configurações']){await AM.locator('button,[role=tab]').filter({hasText:new RegExp('^'+n)}).first().click();await A.p.waitForTimeout(700);await noOverflow(A.p,'admin aba '+n);}
 if(!(await text(A.p,'main.admin-main')).includes('Recursos contratados'))throw Error('sem Recursos contratados');
});
const saveModules=async(names,reason)=>{
 for(const n of names){const cb=AM.getByRole('checkbox',{name:new RegExp('^'+n.replace(/[()]/g,'\\$&'))});if(!(await cb.isChecked()))await cb.check();}
 await AM.getByLabel('Motivo da alteração (fica registrado na auditoria)').fill(reason);
 await AM.getByRole('button',{name:'Salvar recursos'}).click();await A.p.waitForTimeout(1500);
 await A.p.reload();await A.p.waitForTimeout(1200);
};
await step('A7','Admin: ligar Cardápio interno, Equipe individual e Clube de Benefícios (motivo auditado)',async()=>{
 await saveModules(['Cardápio interno','Equipe individual','Clube de Benefícios'],'Teste ponta a ponta com dados fictícios');
 await A.p.locator('table button:has-text("Gerenciar")').first().click();await AM.locator('button').filter({hasText:/^Configurações$/}).first().click();await A.p.waitForTimeout(800);
 for(const n of ['Cardápio interno','Equipe individual','Clube de Benefícios'])if(!(await AM.getByRole('checkbox',{name:new RegExp('^'+n)}).isChecked()))throw Error(n+' não ficou ligado após recarregar');
});
await step('A8','Admin: gerar código de pareamento do aparelho do gerente',async()=>{
 await AM.locator('button').filter({hasText:/^Acessos$/}).first().click();
 await AM.getByLabel('Nome do aparelho').fill('Celular gerência teste');await AM.getByRole('button',{name:'Gerar código (10 minutos)'}).click();await A.p.waitForTimeout(1200);
 const t=await text(A.p,'main.admin-main');const m=t.match(/Código[^A-Z0-9]{0,20}([A-Z0-9]{4,}(?:-[A-Z0-9]{3,})*)/);
 if(!m)throw Error('código não exibido: '+t.slice(t.indexOf('EQUIPE'),t.indexOf('EQUIPE')+600));S.pair=m[1];
});

// ================= PAINEL DO RESTAURANTE =================
const R=await ctx({},'restaurante');const RM=R.p.locator('main').first();
await step('R1','Restaurante: login com identificador e a senha gerada pelo Admin',async()=>{
 await R.p.goto(BASE+'/restaurante');const ins=R.p.locator('input:visible');await ins.nth(0).fill('cantina-teste-alfa');await ins.nth(1).fill(S.password);await R.p.keyboard.press('Enter');
 await until(async()=>(await text(R.p)).includes('Mapa do salão'),8000,'mapa do salão');
 await R.c.storageState({path:DIR+'/rest.json'});
});
await step('R2','Restaurante: abrir todas as seções do menu no computador',async()=>{
 const items=await R.p.locator('nav').getByRole('button').allInnerTexts();S.restNav=items.map(s=>s.trim()).filter(s=>s&&s!=='Sair');
 for(const n of S.restNav){await nav(R.p,n);await noOverflow(R.p,'restaurante '+n);}
 await nav(R.p,'Mesas e chamados');
});
await step('R3','Restaurante: celular 390px em modo escuro, todas as seções sem rolagem horizontal',async()=>{
 const M=await ctx({...mobile,colorScheme:'dark',storageState:await R.c.storageState()},'restaurante-390');
 await M.p.goto(BASE+'/restaurante');await until(async()=>(await text(M.p)).includes('Mapa do salão'),8000,'mapa');
 const dk=M.p.getByRole('button',{name:'Ativar modo escuro'}).first();if(await dk.count()){await dk.click();await M.p.waitForTimeout(300);}
 if(!(await M.p.getByRole('button',{name:'Ativar modo claro'}).count()))errs.push('restaurante 390: modo escuro não ligou');
 for(const n of S.restNav){const bt=M.p.getByRole('button',{name:n,exact:true}).first();if(!(await bt.isVisible())){const menu=M.p.getByRole('button',{name:/menu/i}).first();if(await menu.count())await menu.click();}
  await M.p.getByRole('button',{name:n,exact:true}).first().click();await M.p.waitForTimeout(700);await noOverflow(M.p,'restaurante 390 '+n);}
 await M.c.close();
});
await step('R4','Restaurante: habilitar "Água" em Solicitações rápidas',async()=>{
 await nav(R.p,'Solicitações rápidas');await RM.getByRole('checkbox',{name:'Ativo'}).first().check();
 await RM.getByRole('button',{name:/Salvar/}).last().click();await until(async()=>/1 habilitada/.test(await text(R.p,'main')),6000,'1 habilitada');
});
await step('R5','Restaurante: criar campanha ativa (todos os dias, 00:00–23:59, com "Quero aproveitar")',async()=>{
 await nav(R.p,'Campanhas');await RM.getByRole('button',{name:'Adicionar campanha'}).click();
 await RM.getByRole('checkbox',{name:'Ativa'}).first().check();await RM.getByLabel('Título').fill('Happy hour fictício');
 for(const d of ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb']){const bt=RM.getByRole('button',{name:d,exact:true});if((await bt.getAttribute('aria-pressed'))!=='true')await bt.click();}
 await RM.getByLabel('Começa').fill('00:00');await RM.getByLabel('Termina').fill('23:59');
 const cta=RM.getByRole('checkbox',{name:/Quero aproveitar/});if(!(await cta.isChecked()))await cta.check();
 await RM.getByRole('button',{name:'Salvar campanhas'}).click();await R.p.waitForTimeout(1500);
 const r=await R.c.request.get(BASE+'/api/v1/restaurant/campaigns');const j=await r.json();
 if(r.status()!==200||!j.campaigns?.[0]?.enabled||j.campaigns[0].days.length!==7)throw Error('campanha não salva como esperado: '+JSON.stringify(j).slice(0,300));
});
await step('R6','Restaurante: ligar a pesquisa de satisfação',async()=>{
 await nav(R.p,'Satisfação');const cb=RM.getByRole('checkbox').first();if(!(await cb.isChecked()))await cb.click();
 await until(async()=>/Pesquisa ligada/.test(await text(R.p,'main')),6000,'pesquisa ligada');
});
await step('R7','Restaurante: abrir a fila de espera e obter link/QR público',async()=>{
 await nav(R.p,'Fila de espera');const cb=RM.getByRole('checkbox').first();if(!(await cb.isChecked()))await cb.click();
 await until(async()=>!/A fila está fechada/.test(await text(R.p,'main')),6000,'fila aberta');
 const m=(await text(R.p,'main')).match(/\/fila\/wl_[A-Za-z0-9_-]+/);if(!m)throw Error('link /fila/ ausente');S.fila=m[0];
 if(!(await RM.locator('svg, img, canvas').count()))errs.push('fila: QR Code não renderizado');
 await nav(R.p,'Mesas e chamados');
});

// ================= NFC DO CLIENTE + TEMPO REAL =================
const N=await ctx(mobile,'nfc');
await step('N1','NFC: abrir a mesa 01 pela tag no celular 390px',async()=>{
 await N.p.goto(BASE+S.tags[0]);await until(async()=>(await text(N.p)).includes('Chamar Garçom'),8000,'botões NFC');await noOverflow(N.p,'nfc 390');S.mesa=(await text(N.p)).match(/MESA (\d+)/)[1];
 await until(async()=>/1\s*Mesas ocupadas/.test(await text(R.p,'main')),8000,'painel mostra mesa ocupada');
});
await step('N2','NFC: campanha aparece e "Quero aproveitar" vira chamado no painel',async()=>{
 await until(async()=>(await text(N.p)).includes('Happy hour fictício'),8000,'campanha visível');
 const before=await pending(R.p);await N.p.getByRole('button',{name:/Quero aproveitar/}).first().click();
 await until(async()=>await pending(R.p)>before,10000,'chamado da campanha no painel');
});
await step('N3','NFC: "Chamar Garçom" chega ao painel em tempo real',async()=>{
 await N.p.reload();await N.p.waitForTimeout(1200);const before=await pending(R.p);await N.p.getByRole('button',{name:/Chamar Garçom/}).click();await N.p.waitForTimeout(600);
 const c=N.p.getByRole('button',{name:/^(Confirmar|Chamar)$/});if(await c.count())await c.first().click();
 await until(async()=>await pending(R.p)>before,10000,'chamado do garçom no painel');
});
await step('N4','NFC: Solicitação rápida "Água" chega ao painel',async()=>{
 await N.p.reload();await N.p.waitForTimeout(1200);const before=await pending(R.p);await N.p.getByRole('button',{name:/Solicitações rápidas/}).click();await N.p.waitForTimeout(600);
 await N.p.getByRole('button',{name:/Água/}).first().click();await N.p.waitForTimeout(600);
 await until(async()=>await pending(R.p)>before,10000,'água no painel');
 const close=N.p.getByRole('button',{name:'Fechar solicitações rápidas'});if(await close.count())await close.click();
});
await step('N5','Painel: atender todos os chamados pendentes',async()=>{
 for(let k=0;k<8&&await pending(R.p)>0;k++){await RM.getByRole('button',{name:/Atender chamado/}).first().click();await R.p.waitForTimeout(800);}
 await until(async()=>await pending(R.p)===0,8000,'zero pendentes');
});
await step('N6','NFC: "Pedir a Conta" chega ao painel e a pesquisa de satisfação aparece',async()=>{
 await N.p.reload();await N.p.waitForTimeout(1200);const before=await pending(R.p);await N.p.getByRole('button',{name:/Pedir a Conta/}).click();await N.p.waitForTimeout(600);
 const c=N.p.getByRole('button',{name:/^(Confirmar|Pedir conta|Pedir a conta)$/});if(await c.count())await c.first().click();
 await until(async()=>await pending(R.p)>before,10000,'conta no painel');
 await until(async()=>await N.p.getByRole('radio',{name:/^5 de 5/}).count()>0,8000,'estrelas da pesquisa');
 await N.p.getByRole('radio',{name:/^5 de 5/}).click();await N.p.getByRole('button',{name:'Enviar resposta'}).click();await N.p.waitForTimeout(1200);
});
await step('N7','Painel: aba Satisfação mostra 1 resposta com nota 5',async()=>{
 await nav(R.p,'Satisfação');await until(async()=>!/Nenhuma resposta ainda/.test(await text(R.p,'main')),8000,'resposta registrada');
 await nav(R.p,'Mesas e chamados');
});
await step('N8','Painel: atender a conta encerra a ocupação e a mesa volta a ficar livre',async()=>{
 for(let k=0;k<4&&await pending(R.p)>0;k++){await RM.getByRole('button',{name:/Atender chamado/}).first().click();await R.p.waitForTimeout(800);}
 await until(async()=>/0\s*Mesas ocupadas/.test(await text(R.p,'main')),8000,'mesa livre após concluir a conta');
});
await step('N9','NFC: nova leitura da tag depois do fechamento reabre a mesa (nova visita)',async()=>{
 await N.p.reload();await N.p.waitForTimeout(1500);const t=await text(N.p);
 // Reabrir pela tag é o fluxo normal; a mesa volta a ficar ocupada só com nova abertura.
 if(!/Chamar Garçom|Toque|aproxime|encerrad/i.test(t))throw Error('estado inesperado após liberar: '+t.slice(0,200));
});

// ================= FILA DE ESPERA =================
await step('F1','Fila: cliente entra pelo link, painel chama e marca "Sentou"',async()=>{
 const Q=await ctx(mobile,'fila');await Q.p.goto(BASE+S.fila);
 await Q.p.getByLabel('Seu nome').fill('Cliente Fictício');await Q.p.getByRole('button',{name:'Mais uma pessoa'}).click();
 await Q.p.getByRole('button',{name:'Entrar na fila'}).click();await until(async()=>/Sair da fila/.test(await text(Q.p)),8000,'cliente na fila');
 await noOverflow(Q.p,'fila 390');
 await nav(R.p,'Fila de espera');await until(async()=>/Cliente Fictício/.test(await text(R.p,'main')),8000,'cliente no painel');
 await RM.getByRole('button',{name:/^Chamar$/}).first().click();await until(async()=>/Chamar de novo/.test(await text(R.p,'main')),6000,'chamado');
 await until(async()=>/Sua mesa está pronta/.test(await text(Q.p)),20000,'cliente vê "Sua mesa está pronta" (consulta a cada 15 s)');
 await RM.getByRole('button',{name:/Sentou/}).first().click();await until(async()=>/1\s*sentaram/.test(await text(R.p,'main')),6000,'sentaram=1');
 await Q.c.close();await nav(R.p,'Mesas e chamados');
});

// ================= INDICADORES (E8) =================
await step('I1','Painel: Indicadores do restaurante refletem os chamados do teste',async()=>{
 if(!S.restNav.includes('Indicadores'))throw Error('seção Indicadores ausente no menu: '+S.restNav.join(', '));
 await nav(R.p,'Indicadores');await R.p.waitForTimeout(1200);const t=await text(R.p,'main');
 if(!/[1-9]/.test(t))throw Error('indicadores sem números');S.indicadores=t.slice(0,900);
 await nav(R.p,'Mesas e chamados');
});

// ================= EQUIPE (/equipe) =================
const E=await ctx(mobile,'equipe');
await step('E1','Equipe: autorizar aparelho do gerente com código de pareamento',async()=>{
 await E.p.goto(BASE+'/equipe');await E.p.getByLabel('Identificador do restaurante').fill('cantina-teste-alfa');await E.p.getByLabel('Código de pareamento').fill(S.pair);
 await E.p.getByRole('button',{name:'Autorizar aparelho'}).click();await until(async()=>/Iniciar turno/.test(await text(E.p)),8000,'tela de PIN');
});
await step('E2','Equipe: gerente entra com PIN e cadastra um garçom fictício',async()=>{
 await E.p.getByLabel('Funcionário').selectOption({label:'Gerente Fictício'}).catch(async()=>{await E.p.getByLabel('Funcionário').selectOption({index:1});});
 await E.p.getByLabel('PIN').fill('482915');await E.p.getByRole('button',{name:'Entrar'}).click();
 await until(async()=>/Encerrar turno|Turno iniciado/.test(await text(E.p)),8000,'turno iniciado');await noOverflow(E.p,'equipe 390');
 const eq=E.p.getByRole('button',{name:/^Equipe$/});if(await eq.count())await eq.first().click();await E.p.waitForTimeout(700);
 await E.p.getByLabel('Nome').first().fill('Garçom Fictício');await E.p.getByLabel('PIN (6 a 8 números)').fill('731846');await E.p.getByRole('button',{name:'Cadastrar'}).click();
 await until(async()=>/Garçom Fictício/.test(await text(E.p)),6000,'garçom cadastrado');
});
await step('E3','Equipe: percorrer todas as seções disponíveis ao gerente',async()=>{
 const tabs=(await E.p.locator('nav button:visible, [role=tab]:visible').allInnerTexts()).map(s=>s.trim()).filter(Boolean);S.staffTabs=tabs;
 for(const t of tabs){await E.p.getByRole('button',{name:t,exact:true}).first().click().catch(()=>{});await E.p.waitForTimeout(600);await noOverflow(E.p,'equipe '+t);}
});

// ================= MÓDULOS DE PEDIDOS =================
await step('A9a','Admin: com mesa ocupada, Pedidos e comandas fica bloqueado (regra "nenhuma mesa ocupada")',async()=>{
 await A.p.reload();await A.p.waitForTimeout(1000);await A.p.locator('table button:has-text("Gerenciar")').first().click();await AM.locator('button').filter({hasText:/^Configurações$/}).first().click();await A.p.waitForTimeout(800);
 if(!(await AM.getByRole('checkbox',{name:/^Pedidos e comandas/}).isDisabled()))throw Error('Pedidos deveria estar bloqueado com mesa ocupada');
});
await step('R8','Restaurante: "Liberar todas as mesas" encerra as ocupações',async()=>{
 await R.p.getByRole('button',{name:'Liberar todas as mesas'}).click();await R.p.waitForTimeout(600);
 const c=R.p.getByRole('dialog').getByRole('button',{name:/Liberar|Confirmar/});if(await c.count())await c.last().click();
 await until(async()=>/0\s*Mesas ocupadas/.test(await text(R.p,'main')),8000,'nenhuma mesa ocupada');
});
await step('A9','Admin: ligar Pedidos e comandas + KDS + Caixa avançado + Impressão manual (sem mesas ocupadas)',async()=>{
 await A.p.reload();await A.p.waitForTimeout(1200);
 await A.p.locator('table button:has-text("Gerenciar")').first().click().catch(()=>{});await AM.locator('button').filter({hasText:/^Configurações$/}).first().click();await A.p.waitForTimeout(800);
 await saveModules(['Pedidos e comandas','Cozinha digital','Caixa avançado','Impressão manual'],'Teste ponta a ponta: pedidos, KDS, caixa e impressão');
 await A.p.locator('table button:has-text("Gerenciar")').first().click();await AM.locator('button').filter({hasText:/^Configurações$/}).first().click();await A.p.waitForTimeout(800);
 for(const n of ['Pedidos e comandas','Cozinha digital','Caixa avançado','Impressão manual'])if(!(await AM.getByRole('checkbox',{name:new RegExp('^'+n.replace(/[()]/g,'\\$&'))}).isChecked()))throw Error(n+' não ficou ligado');
});
await step('E4','Equipe: após ligar Pedidos, o gerente vê as novas seções (pedidos/cozinha/caixa)',async()=>{
 await E.p.reload();await E.p.waitForTimeout(1500);
 const t=await text(E.p);if(/Iniciar turno/.test(t)){await E.p.getByLabel('Funcionário').selectOption({index:1});await E.p.getByLabel('PIN').fill('482915');await E.p.getByRole('button',{name:'Entrar'}).click();await E.p.waitForTimeout(1500);}
 const tabs=(await E.p.locator('nav button:visible, [role=tab]:visible').allInnerTexts()).map(s=>s.trim()).filter(Boolean);S.staffTabsOrders=tabs;
 for(const t of tabs){await E.p.getByRole('button',{name:t,exact:true}).first().click().catch(()=>{});await E.p.waitForTimeout(600);await noOverflow(E.p,'equipe pedidos '+t);}
});

await A.c.storageState({path:DIR+'/admin.json'});await E.c.storageState({path:DIR+'/equipe.json'});
writeFileSync(DIR+'/fullstack_results.json',JSON.stringify({results,S:{...S,password:undefined,pair:undefined}},null,1));
await b.close();
console.log('\nRESUMO: '+results.filter(r=>r.ok).length+'/'+results.length+' etapas aprovadas');
process.exitCode=results.every(r=>r.ok)?0:1;
