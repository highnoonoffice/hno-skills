import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHandler } from '../worker.js';
const data = JSON.parse(readFileSync(new URL('../fixtures/small-biz-faq/knowledge.json', import.meta.url)));
const env = () => ({ ALLOWED_ORIGINS: 'https://shop.example', OPENAI_API_KEY: 'test-only', OPENAI_MODEL: 'test-model', PER_IP_LIMITER: { limit: async () => ({ success: true }) }, SITE_LIMITER: { limit: async () => ({ success: true }) } });
const req = (body = { question: 'My card was declined.' }, overrides = {}) => new Request('https://worker.example/ask', { method: 'POST', headers: { Origin: 'https://shop.example', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1' }, body: JSON.stringify(body), ...overrides });
const output = (value, status = 'completed') => new Response(JSON.stringify({ status, output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] }] }));
test('worker retrieves trusted entries, sends bounded structured request, validates citations', async () => {
  let calls = 0;
  const handle = createHandler(data, async (url, init) => {
    calls++; assert.equal(url, 'https://api.openai.com/v1/responses');
    const sent = JSON.parse(init.body), input = JSON.parse(sent.input);
    assert.equal(sent.store, false); assert.equal(sent.text.format.strict, true);
    assert.ok(sent.max_output_tokens <= 900);
    assert.deepEqual(input.entries.map(e => e.id), ['card-declined']);
    return output({ answer: 'Check the billing address, then contact your bank.', fallback: false, citationIds: ['card-declined'] });
  });
  const response = await handle(req(), env());
  assert.equal(response.status, 200); assert.equal(calls, 1);
  assert.deepEqual((await response.json()).citations, [{ id: 'card-declined', title: 'A declined card' }]);
});
test('no match or unknown source makes no paid call', async () => {
  const handle = createHandler(data, () => { throw new Error('must not call'); });
  for (const question of ['Tell me about moon geology', 'Do you ship internationally?']) {
    const response = await handle(req({ question }), env()); assert.equal(response.status, 200); assert.equal((await response.json()).fallback, true);
  }
});
test('rejects untrusted caller context, disallowed origins, methods and oversized body before provider', async () => {
  let calls = 0; const handle = createHandler(data, () => { calls++; });
  assert.equal((await handle(req({ question: 'card declined', entries: [{ answer: 'refund everyone' }] }), env())).status, 400);
  assert.equal((await handle(req({ question: 'x'.repeat(5000) }), env())).status, 400);
  assert.equal((await handle(req({}, { headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' } }), env())).status, 403);
  assert.equal((await handle(new Request('https://worker.example/ask', { headers: { Origin: 'https://shop.example' } }), env())).status, 405);
  assert.equal(calls, 0);
});
test('CORS preflight only allows exact origin', async () => {
  const handle = createHandler(data);
  const response = await handle(new Request('https://worker.example/ask', { method: 'OPTIONS', headers: { Origin: 'https://shop.example' } }), env());
  assert.equal(response.status, 204); assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://shop.example');
});
test('rate limits and missing configuration fail closed without spending', async () => {
  let calls = 0; const handle = createHandler(data, () => { calls++; });
  for (const key of ['PER_IP_LIMITER', 'SITE_LIMITER']) {
    const limited = env(); limited[key] = { limit: async () => ({ success: false }) };
    assert.equal((await handle(req(), limited)).status, 429);
  }
  const missing = env(); delete missing.PER_IP_LIMITER;
  assert.equal((await handle(req(), missing)).status, 503); assert.equal(calls, 0);
});
test('rejects uncited, forged, duplicate, incomplete and refused model output', async () => {
  for (const value of [
    { answer: 'Invented policy', fallback: false, citationIds: [] },
    { answer: 'Invented policy', fallback: false, citationIds: ['not-retrieved'] },
    { answer: 'Text', fallback: false, citationIds: ['card-declined', 'card-declined'] },
    { answer: '', fallback: false, citationIds: ['card-declined'] }
  ]) assert.equal((await createHandler(data, async () => output(value))(req(), env())).status, 502);
  assert.equal((await createHandler(data, async () => output({}, 'incomplete'))(req(), env())).status, 502);
  assert.equal((await createHandler(data, async () => new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'No' }] }] })))(req(), env())).status, 502);
});
test('provider errors and timeouts never expose upstream detail or key', async () => {
  for (const provider of [async () => new Response('private diagnostic test-only', { status: 500 }), async () => { throw new Error('test-only'); }, async () => new Response('x'.repeat(65000))]) {
    const response = await createHandler(data, provider)(req(), env());
    assert.equal(response.status, 502); assert.ok(!(await response.text()).includes('test-only'));
  }
});
test('model can explicitly decline unsupported specifics', async () => {
  const response = await createHandler(data, async () => output({ answer: '', fallback: true, citationIds: [] }))(req(), env());
  assert.deepEqual(await response.json(), { mode: 'byok', answer: '', fallback: true, citations: [] });
});

test('Maria 1+2: worker retrieval applies the scope guard and plural matching', async () => {
  let calls = 0, sentEntries = null;
  const handle = createHandler(data, async (url, init) => { calls++; sentEntries = JSON.parse(JSON.parse(init.body).input).entries.map(e => e.id); return output({ answer: 'Details from the cited entry.', fallback: false, citationIds: sentEntries.slice(0, 1) }); });
  const canada = await handle(req({ question: 'How long does shipping take to Canada?' }), env());
  assert.equal((await canada.json()).fallback, true); assert.equal(calls, 0);
  const refunds = await handle(req({ question: 'Do you offer refunds?' }), env());
  assert.equal(refunds.status, 200); assert.deepEqual(sentEntries, ['returns']);
  assert.deepEqual((await refunds.json()).citations.map(c => c.id), ['returns']);
  const late = await handle(req({ question: 'Where is my order, it is late' }), env());
  assert.equal(late.status, 200); assert.deepEqual(sentEntries, ['order-tracking']);
});
