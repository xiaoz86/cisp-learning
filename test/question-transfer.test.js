import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { loadTransferredBank } from '../src/question-transfer.js';

const origin = 'https://study.example';
const fixedPath = '/personal-question-bank.bin';
const error = { message: '无法载入私用题库。请检查导入链接或密钥，并确认网络连接。' };

async function encrypt(text) {
  const raw = webcrypto.getRandomValues(new Uint8Array(32));
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const key = await webcrypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const encrypted = await webcrypto.subtle.encrypt(
    { name: 'AES-GCM', iv, tagLength: 128 }, key, new TextEncoder().encode(text),
  );
  return { code: Buffer.from(raw).toString('base64url'), packet: Buffer.concat([iv, Buffer.from(encrypted)]) };
}

test('a pasted key and a same-origin absolute link decrypt identical UTF-8 JSON without sending the key', async t => {
  const text = '[{"source":{"name":"私用练习"},"questions":[]}]';
  const { code, packet } = await encrypt(text);
  Object.defineProperty(globalThis, 'location', { value: new URL(origin), configurable: true });
  t.after(() => { delete globalThis.location; });
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(packet));
  assert.equal(await loadTransferredBank(code), text);
  assert.equal(await loadTransferredBank(`${origin}/add-question-bank#${code}`), text);
  for (const call of fetch.mock.calls) {
    assert.deepEqual(call.arguments, [fixedPath, {
      cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    }]);
  }
});

test('invalid keys and links are rejected before any network request', async t => {
  const code = 'A'.repeat(43);
  Object.defineProperty(globalThis, 'location', { value: new URL(origin), configurable: true });
  t.after(() => { delete globalThis.location; });
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error('unexpected fetch'); });
  for (const value of [
    null, '', code.slice(1), code + '=', 'A'.repeat(42) + 'B', '/' + code.slice(1),
    `https://study.example.other/add-question-bank#${code}`, `${origin}/add-question-bank?key=${code}`,
    `${origin}/other#${code}`, `/add-question-bank#${code}`,
  ]) await assert.rejects(loadTransferredBank(value), error);
  assert.equal(fetch.mock.callCount(), 0);
});

test('network failure, incorrect key, damaged packet and invalid JSON expose the same error', async t => {
  const { code, packet } = await encrypt('[]');
  const wrong = await encrypt('[]');
  const invalid = await encrypt('not JSON');
  const changed = Buffer.from(packet);
  changed[changed.length - 1] ^= 1;
  const fetch = t.mock.method(globalThis, 'fetch');
  for (const [input, response] of [
    [code, () => Promise.reject(Error('offline'))],
    [code, () => new Response(null, { status: 404 })],
    [wrong.code, () => new Response(packet)],
    [code, () => new Response(changed)],
    [code, () => new Response(new Uint8Array(12))],
    [invalid.code, () => new Response(invalid.packet)],
  ]) {
    fetch.mock.mockImplementation(response);
    await assert.rejects(loadTransferredBank(input), error);
  }
});
