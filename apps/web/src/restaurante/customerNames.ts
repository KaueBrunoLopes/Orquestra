/** Nome operacional restrito ao painel autenticado; sem telefone ou armazenamento local. */
export function operationalCustomerLabel(names:readonly string[]|undefined):string{
 if(!names?.length)return '';
 if(names.length===1)return names[0];
 if(names.length===2)return names.join(' e ');
 return names.slice(0,2).join(', ')+` e mais ${names.length-2}`;
}
