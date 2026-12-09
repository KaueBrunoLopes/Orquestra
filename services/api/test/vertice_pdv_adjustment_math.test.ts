import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateBillAdjustment} from '../src/domain/verticeBillAdjustmentMath.ts';
test('PDV alocação determinística de centavos, taxa após desconto e 100%',()=>{
 const items=[{id:'b',seatNumber:2,baseCents:1},{id:'a',seatNumber:1,baseCents:1},{id:'c',seatNumber:null,baseCents:1}];
 const result=calculateBillAdjustment(items,'FIXED',1,5000);
 assert.equal(result.discountCents,1);assert.equal(result.feeCents,1);
 assert.equal(result.lines.find(x=>x.id==='a')?.discountCents,1);
 assert.equal(result.lines.find(x=>x.id==='b')?.feeCents,1);
 assert.equal(calculateBillAdjustment(items,'PERCENT',10000,1000).feeCents,0);
 assert.throws(()=>calculateBillAdjustment(items,'FIXED',4,1000));
});
