/** Gerador de QR Code próprio (fila de espera, E7, 06/12/2026), sem dependência nova.
 *  Modo byte (UTF-8), correção L, versões 1 a 5 (bloco único): até 106 bytes, o bastante para o link da fila.
 *  Segue a especificação ISO/IEC 18004; conferido com um leitor real em services/api/test/vertice_waitlist.test.ts. */
const DATA=[0,19,34,55,80,108],EC=[0,7,10,15,20,26];
function mul(x:number,y:number){let z=0;for(let i=7;i>=0;i--){z=(z<<1)^((z>>>7)*0x11d);z^=((y>>>i)&1)*x;}return z&255;}
function divisor(degree:number){const r=new Array<number>(degree).fill(0);r[degree-1]=1;let root=1;
 for(let i=0;i<degree;i++){for(let j=0;j<degree;j++){r[j]=mul(r[j],root);if(j+1<degree)r[j]^=r[j+1];}root=mul(root,2);}return r;}
function remainder(data:number[],div:number[]){const r=new Array<number>(div.length).fill(0);
 for(const b of data){const f=b^(r.shift() as number);r.push(0);div.forEach((d,i)=>{r[i]^=mul(d,f);});}return r;}
const MASKS:((x:number,y:number)=>boolean)[]=[(x,y)=>(x+y)%2===0,(_x,y)=>y%2===0,x=>x%3===0,(x,y)=>(x+y)%3===0,
 (x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,(x,y)=>x*y%2+x*y%3===0,(x,y)=>(x*y%2+x*y%3)%2===0,(x,y)=>((x+y)%2+x*y%3)%2===0];

/** Matriz do QR (true = módulo escuro), sem a margem branca. Lança erro se o texto não couber. */
export function qrMatrix(text:string):boolean[][]{
 const bytes=Array.from(new TextEncoder().encode(text));
 const version=[1,2,3,4,5].find(v=>12+bytes.length*8<=DATA[v]*8);
 if(!version)throw Error('QR_TOO_LONG');
 const bits:number[]=[];const put=(value:number,len:number)=>{for(let i=len-1;i>=0;i--)bits.push((value>>>i)&1);};
 put(4,4);put(bytes.length,8);for(const b of bytes)put(b,8);
 const capacity=DATA[version]*8;put(0,Math.min(4,capacity-bits.length));while(bits.length%8)bits.push(0);
 const data:number[]=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>a<<1|b,0));
 for(let pad=0xec;data.length<DATA[version];pad^=0xec^0x11)data.push(pad);
 const codewords=[...data,...remainder(data,divisor(EC[version]))];
 const size=17+version*4;
 const modules=Array.from({length:size},()=>new Array<boolean>(size).fill(false));
 const fixed=Array.from({length:size},()=>new Array<boolean>(size).fill(false));
 const set=(x:number,y:number,dark:boolean)=>{modules[y][x]=dark;fixed[y][x]=true;};
 for(let i=0;i<size;i++){set(6,i,i%2===0);set(i,6,i%2===0);}
 for(const [cx,cy] of [[3,3],[size-4,3],[3,size-4]])for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){
  const x=cx+dx,y=cy+dy,d=Math.max(Math.abs(dx),Math.abs(dy));if(x>=0&&x<size&&y>=0&&y<size)set(x,y,d!==2&&d!==4);}
 if(version>=2){const p=size-7;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(p+dx,p+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);}
 const format=(mask:number)=>{
  const value=(1<<3)|mask;let rem=value;for(let i=0;i<10;i++)rem=(rem<<1)^((rem>>>9)*0x537);
  const f=((value<<10)|rem)^0x5412,bit=(i:number)=>((f>>>i)&1)===1;
  for(let i=0;i<=5;i++)set(8,i,bit(i));
  set(8,7,bit(6));set(8,8,bit(7));set(7,8,bit(8));
  for(let i=9;i<15;i++)set(14-i,8,bit(i));
  for(let i=0;i<8;i++)set(size-1-i,8,bit(i));
  for(let i=8;i<15;i++)set(8,size-15+i,bit(i));
  set(8,size-8,true);
 };
 format(0);
 let i=0;
 for(let right=size-1;right>=1;right-=2){
  if(right===6)right=5;
  for(let vert=0;vert<size;vert++)for(let j=0;j<2;j++){
   const x=right-j,y=((right+1)&2)===0?size-1-vert:vert;
   if(!fixed[y][x]&&i<codewords.length*8){modules[y][x]=((codewords[i>>>3]>>>(7-(i&7)))&1)===1;i++;}
  }
 }
 const apply=(mask:number)=>{for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(!fixed[y][x]&&MASKS[mask](x,y))modules[y][x]=!modules[y][x];};
 let best=0,bestScore=Infinity;
 for(let mask=0;mask<8;mask++){apply(mask);format(mask);const s=penalty(modules);if(s<bestScore){best=mask;bestScore=s;}apply(mask);}
 apply(best);format(best);
 return modules;
}
/** Penalidade simplificada (sequências de 5+, blocos 2x2 e equilíbrio claro/escuro) para escolher a máscara. */
function penalty(m:boolean[][]){
 const n=m.length;let score=0,dark=0;
 for(let a=0;a<n;a++){let runH=1,runV=1;
  for(let b=1;b<n;b++){
   if(m[a][b]===m[a][b-1]){runH++;if(runH===5)score+=3;else if(runH>5)score++;}else runH=1;
   if(m[b][a]===m[b-1][a]){runV++;if(runV===5)score+=3;else if(runV>5)score++;}else runV=1;
  }}
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){if(m[y][x])dark++;
  if(x<n-1&&y<n-1&&m[y][x]===m[y][x+1]&&m[y][x]===m[y+1][x]&&m[y][x]===m[y+1][x+1])score+=3;}
 return score+Math.floor(Math.abs(dark*20-n*n*10)/(n*n))*10;
}
/** Caminho SVG (um retângulo por módulo escuro) com margem de 4 módulos. */
export function qrSvgPath(matrix:boolean[][]){
 let d='';matrix.forEach((row,y)=>row.forEach((dark,x)=>{if(dark)d+=`M${x+4} ${y+4}h1v1h-1z`;}));
 return {d,size:matrix.length+8};
}
