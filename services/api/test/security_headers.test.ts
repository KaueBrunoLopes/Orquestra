import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

const file=readFileSync(join(process.cwd(),'apps/web/public/_headers'),'utf8');
const headers=new Map(
 file.split('\n')
  .map(line=>line.trim())
  .filter(line=>line&&!line.startsWith('#')&&line.includes(':'))
  .map(line=>{const index=line.indexOf(':');return [line.slice(0,index).toLowerCase(),line.slice(index+1).trim()] as const;})
);

test('frontend nao revela URL da tag NFC via Referer e nega embedding',()=>{
 assert.match(file,/^\/\*$/m);
 assert.equal(headers.get('referrer-policy'),'no-referrer');
 assert.equal(headers.get('x-content-type-options'),'nosniff');
 assert.equal(headers.get('x-frame-options'),'DENY');
});

test('CSP permite assets necessarios, mas bloqueia scripts arbitrarios e objetos',()=>{
 const csp=headers.get('content-security-policy')||'';
 assert.match(csp,/default-src 'self'/);
 assert.match(csp,/script-src 'self'/);
 assert.match(csp,/object-src 'none'/);
 assert.match(csp,/frame-ancestors 'none'/);
 assert.match(csp,/base-uri 'none'/);
 assert.match(csp,/connect-src 'self' wss:\/\/orquestra-homolog\.kauenegeko\.workers\.dev/);
 assert.match(csp,/https:\/\/fonts\.googleapis\.com/);
 assert.match(csp,/https:\/\/fonts\.gstatic\.com/);
 assert.match(csp,/img-src 'self' https: data:/);
 assert.doesNotMatch(csp,/unsafe-eval/);
 assert.doesNotMatch(csp,/script-src[^;]*\*/);
});
