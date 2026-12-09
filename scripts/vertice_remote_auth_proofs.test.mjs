import test from 'node:test';
import assert from 'node:assert/strict';
import {HOMOLOG_ORIGIN,LOAD_LIMITS,allowedTarget,parseServerFrames,percentile,sessionCookie,controlledLoad,runProofs} from './vertice_remote_auth_proofs.mjs';

test('somente homologacao; local apenas com opt-in', () => {
 assert.equal(allowedTarget(HOMOLOG_ORIGIN), true);
 assert.equal(allowedTarget('https://restaurante.toorusolucoes.com.br'), false);
 assert.equal(allowedTarget('https://restaurante.toorusolucoes.com.br', {allowLocal: true}), false);
 assert.equal(allowedTarget('http://127.0.0.1:8787'), false);
 assert.equal(allowedTarget('http://127.0.0.1:8787', {allowLocal: true}), true);
 assert.equal(allowedTarget('http://evil.example:8787', {allowLocal: true}), false);
});

test('producao e recusada antes de qualquer requisicao', async () => {
 await assert.rejects(runProofs({origin: 'https://restaurante.toorusolucoes.com.br', slug: 'x', password: 'y', log: () => {}}), /not homologation/);
 await assert.rejects(runProofs({origin: HOMOLOG_ORIGIN, slug: '', password: '', log: () => {}}), /credentials missing/);
});

test('orcamento de carga nao pode ser ampliado', async () => {
 await assert.rejects(controlledLoad(HOMOLOG_ORIGIN, '', {maxRequests: LOAD_LIMITS.maxRequests + 1}), /budget/);
 await assert.rejects(controlledLoad(HOMOLOG_ORIGIN, '', {concurrency: LOAD_LIMITS.maxConcurrency + 1}), /budget/);
 await assert.rejects(controlledLoad(HOMOLOG_ORIGIN, '', {seconds: LOAD_LIMITS.maxSeconds + 1}), /budget/);
});

test('frames do servidor: texto, fechamento com codigo e frame incompleto', () => {
 const text = Buffer.from([0x81, 0x02, 0x68, 0x69]);
 const close = Buffer.from([0x88, 0x02, 0x03, 0xf0]);
 const partial = Buffer.from([0x81, 0x05, 0x61]);
 const {frames, rest} = parseServerFrames(Buffer.concat([text, close, partial]));
 assert.deepEqual(frames.map(f => f.opcode), [0x1, 0x8]);
 assert.equal(frames[1].closeCode, 1008);
 assert.equal(rest.length, 3);
 const long = Buffer.concat([Buffer.from([0x82, 126, 0x01, 0x00]), Buffer.alloc(256)]);
 assert.equal(parseServerFrames(long).frames[0].length, 256);
 assert.throws(() => parseServerFrames(Buffer.from([0x81, 0x81, 0, 0, 0, 0, 0x61])), /masked/);
});

test('percentis e cookie de sessao sem vazar outros cookies', () => {
 assert.equal(percentile([], 95), null);
 assert.equal(percentile([10, 20, 30, 40], 50), 20);
 assert.equal(percentile([10, 20, 30, 40], 95), 40);
 assert.equal(sessionCookie(['outro=1; Path=/', 'tooru_rest=abc; HttpOnly; Secure']), 'tooru_rest=abc');
 assert.equal(sessionCookie(undefined), null);
 assert.equal(sessionCookie(['tooru_rest=; Max-Age=0']), null);
});
