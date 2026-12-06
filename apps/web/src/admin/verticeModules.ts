/** Módulos Vértice: nomes, descrições e dependências exibidas no Admin (UX 05/12/2026).
 * As regras continuam no servidor (routes/verticeAdminModules.ts); aqui só explicamos e marcamos as
 * dependências automaticamente para o usuário não esbarrar no erro MODULE_DEPENDENCY_REQUIRED. */
export type ModuleKey='menu'|'staff'|'orders'|'kds'|'billing'|'manualPrint'|'loyalty';
export type ModuleFlags=Record<ModuleKey,boolean>;
export type ModulesSnapshot={modules:ModuleFlags;revision:number;occupied:boolean;openChecks:boolean;managerReady:boolean;keysReady:boolean;csrfToken:string};

export const MODULES:{key:ModuleKey;label:string;description:string;needs:string}[]=[
 {key:'menu',label:'Cardápio interno',description:'Categorias, produtos, fotos, preços e itens esgotados, visíveis no NFC.',needs:''},
 {key:'staff',label:'Equipe individual',description:'Cada funcionário com PIN em aparelho autorizado (/equipe). O gerente, criado pela TOORU, cadastra a equipe.',needs:'Chaves da equipe configuradas no servidor'},
 {key:'orders',label:'Pedidos e comandas',description:'Pedidos pelo NFC e pelo garçom, comanda por rodadas e transferências.',needs:'Cardápio, Equipe e Cozinha digital; gerente criado; nenhuma mesa ocupada'},
 {key:'kds',label:'Cozinha digital (KDS)',description:'Fila de preparo por setor e etapas; sempre junto com Pedidos.',needs:'Pedidos e comandas'},
 {key:'billing',label:'Caixa avançado',description:'Pagamentos parciais, rateio, estorno e livro-caixa imutável.',needs:'Pedidos e comandas; nenhuma mesa ocupada'},
 {key:'manualPrint',label:'Impressão manual',description:'Impressão por setor pelo navegador, com reimpressão auditada.',needs:'Cozinha digital; teste com impressora física antes de liberar'},
 {key:'loyalty',label:'Clube de Benefícios',description:'Pontos por valor gasto ou visita, recompensas do restaurante e resgate com código enviado pelo WhatsApp.',needs:'Equipe individual (a equipe lança os pontos com o PIN)'},
];
export const moduleLabel=(k:ModuleKey)=>MODULES.find(m=>m.key===k)!.label;

/** Mesmas dependências de validDependencies() no servidor. */
export function validDependencies(f:ModuleFlags):boolean{
 return (!f.orders||f.menu&&f.staff&&f.kds)&&(!f.kds||f.orders)&&(!f.billing||f.orders)&&(!f.manualPrint||f.kds)&&(!f.loyalty||f.staff);
}
/** Liga ou desliga um módulo levando junto o que ele exige (ou o que depende dele). */
export function toggleModule(f:ModuleFlags,key:ModuleKey,on:boolean):ModuleFlags{
 const n={...f,[key]:on};
 if(on){
  if(key==='orders'||key==='kds'||key==='billing'||key==='manualPrint'){n.orders=true;n.kds=true;n.menu=true;n.staff=true;}
  if(key==='loyalty')n.staff=true;
 }else{
  if(key==='menu'||key==='staff'||key==='orders'||key==='kds'){n.orders=false;n.kds=false;n.billing=false;n.manualPrint=false;}
  if(key==='staff')n.loyalty=false;
 }
 return n;
}
/** Motivo pelo qual o servidor recusaria ligar o módulo agora (null = pode ligar). */
export function blockedReason(s:ModulesSnapshot,key:ModuleKey):string|null{
 const startingOrders=!s.modules.orders&&(key==='orders'||key==='kds'||key==='billing'||key==='manualPrint');
 if(key!=='orders'&&startingOrders&&blockedReason(s,'orders'))return 'Liberado junto com Pedidos e comandas (veja o motivo no cartão de Pedidos).';
 if((key==='staff'||key==='loyalty')&&!s.modules.staff&&!s.keysReady)return 'Falta a chave da equipe no servidor (STAFF_PIN_PEPPER). Configuração da TOORU.';
 if(startingOrders&&!s.keysReady)return 'Faltam as chaves da equipe no servidor.';
 if(startingOrders&&!s.modules.staff)return 'Ligue antes Cardápio interno e Equipe individual e prepare o gerente.';
 if(startingOrders&&!s.managerReady)return 'Falta criar o gerente do restaurante. Faça isso na aba Acessos.';
 if((key==='orders'||key==='kds'||key==='billing')&&(s.occupied||s.openChecks))return 'Há mesas ocupadas ou comandas abertas. Encerre os atendimentos antes.';
 return null;
}
export function changeSummary(before:ModuleFlags,after:ModuleFlags){
 const on=MODULES.filter(m=>!before[m.key]&&after[m.key]).map(m=>m.label);
 const off=MODULES.filter(m=>before[m.key]&&!after[m.key]).map(m=>m.label);
 return {on,off};
}
