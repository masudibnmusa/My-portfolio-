import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../api/chat.js';

async function request(body, ip = '192.0.2.1') {
  const response = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; },
    json(data) { this.body = data; return this; },
  };
  return handler({ method: 'POST', body, headers: { 'x-vercel-forwarded-for': ip }, socket: { remoteAddress: ip } }, response);
}

function setTestKey(t) {
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test';
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  });
}

test('chat limits each client before calling Gemini', async (t) => {
  setTestKey(t);
  const gemini = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  const body = { messages: [{ role: 'user', content: 'Hello' }] };
  for (let i = 0; i < 12; i += 1) assert.equal((await request(body)).code, 200);
  const limited = await request(body);
  assert.equal(limited.code, 429);
  assert.ok(Number(limited.headers['Retry-After']) > 0);
  assert.equal(gemini.mock.callCount(), 12);
  assert.equal((await request(body, '192.0.2.2')).code, 200);
});

test('chat returns a gateway timeout when Gemini misses its deadline', async (t) => {
  setTestKey(t);
  t.mock.method(globalThis, 'fetch', async (_url, { signal }) => {
    assert.ok(signal instanceof AbortSignal);
    throw new DOMException('Timed out', 'TimeoutError');
  });
  const body = { messages: [{ role: 'user', content: 'Hello' }] };
  assert.equal((await request(body, '192.0.2.3')).code, 504);
});
