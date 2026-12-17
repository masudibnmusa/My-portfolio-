import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../api/chat.js';
import { maxMessages, maxReplyLength, maxUserLength } from '../src/chatLimits.js';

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

test('chat validates message boundaries and sends valid history to the configured model', async (t) => {
  setTestKey(t);
  const gemini = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ candidates: [{ content: { parts: [{ text: 'Portfolio answer' }] } }] })
  );
  const user = { role: 'user', content: 'x'.repeat(maxUserLength) };
  const model = { role: 'model', content: 'y'.repeat(maxReplyLength) };
  const messages = Array.from({ length: maxMessages }, (_, index) => index % 2 === 0 ? user : model);

  for (const body of [
    undefined,
    { messages: [] },
    { messages: [null] },
    { messages: [{ role: 'user', content: '  ' }] },
    { messages: [{ ...user, content: user.content + 'x' }] },
    { messages: [user, { ...model, content: model.content + 'y' }, user] },
    { messages: [user, model] },
    { messages: [...messages, model, user] },
  ]) {
    assert.equal((await request(body, '192.0.2.4')).code, 400);
  }
  assert.equal(gemini.mock.callCount(), 0);

  const response = await request({ messages }, '192.0.2.4');
  assert.equal(response.code, 200);
  assert.deepEqual(response.body, { reply: 'Portfolio answer' });
  assert.equal(gemini.mock.callCount(), 1);
  const [url, options] = gemini.mock.calls[0].arguments;
  assert.match(url, /\/models\/gemini-3\.5-flash-lite:generateContent$/);
  assert.equal(options.headers['x-goog-api-key'], 'test');
  const payload = JSON.parse(options.body);
  assert.deepEqual(payload.contents, messages.map(({ role, content }) => ({ role, parts: [{ text: content }] })));
  assert.deepEqual(payload.generationConfig, { maxOutputTokens: 250 });
});
