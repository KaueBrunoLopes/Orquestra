import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
const dist=new URL('../apps/web/dist/',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('.vite/manifest.json',dist),'utf8'));
const entry=Object.entries(manifest).find(([,v])=>v.isEntry);
assert.ok(entry,'entry missing');
const publicEntry=Object.keys(manifest).find(k=>k.endsWith('/ClientEntry.tsx'));
assert.ok(publicEntry,'public chunk missing');
const seen=new Set(),files=new Set();
function walk(k){
 if(seen.has(k))return;seen.add(k);
 const m=manifest[k];assert.ok(m,k);files.add(m.file);
 for(const css of m.css??[])files.add(css);
 for(const i of m.imports??[])walk(i);
}
walk(entry[0]);walk(publicEntry);
assert.ok(![...seen].some(k=>k.endsWith('/main.tsx')),'portal eagerly loaded');
let js=0,css=0,raw=0;
for(const file of files){
 const b=readFileSync(new URL(file,dist)),size=gzipSync(b).length;
 raw+=b.length;
 if(file.endsWith('.js'))js+=size;
 if(file.endsWith('.css'))css+=size;
 console.log(file,b.length,size);
}
console.log(JSON.stringify({publicInitialJsGzip:js,publicInitialCssGzip:css,publicInitialRaw:raw,baselineJsGzip:210400,baselineCssGzip:59890}));
assert.ok(js<180000,'mobile public JS budget exceeded');
assert.ok(css<65000,'mobile public CSS budget exceeded');
