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

// ---- v1.0.2 any-provider tests ----
const base = () => ({ ALLOWED_ORIGINS: 'https://shop.example', PER_IP_LIMITER: { limit: async () => ({ success: true }) }, SITE_LIMITER: { limit: async () => ({ success: true }) } });
const good = { answer: 'Check the billing address, then contact your bank.', fallback: false, citationIds: ['card-declined'] };
const anthropicOut = (text, stop = 'end_turn') => new Response(JSON.stringify({ type: 'message', stop_reason: stop, content: [{ type: 'text', text }] }));
const chatOut = (text, finish = 'stop') => new Response(JSON.stringify({ choices: [{ finish_reason: finish, message: { role: 'assistant', content: text } }] }));

test('v1.0.2 anthropic: Messages API, x-api-key, version header, cited answer', async () => {
  let seen;
  const handle = createHandler(data, async (url, init) => {
    seen = { url, headers: init.headers, body: JSON.parse(init.body) };
    return anthropicOut(JSON.stringify(good));
  });
  const env = { ...base(), PROVIDER: 'anthropic', API_KEY: 'ak-test', MODEL: 'claude-haiku-4-5' };
  const response = await handle(req(), env);
  assert.equal(response.status, 200);
  assert.equal(seen.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(seen.headers['x-api-key'], 'ak-test');
  assert.equal(seen.headers['anthropic-version'], '2023-06-01');
  assert.equal(seen.headers.Authorization, undefined);
  assert.equal(seen.body.model, 'claude-haiku-4-5');
  assert.ok(seen.body.max_tokens <= 900);
  assert.deepEqual(JSON.parse(seen.body.messages[0].content).entries.map(e => e.id), ['card-declined']);
  assert.deepEqual((await response.json()).citations, [{ id: 'card-declined', title: 'A declined card' }]);
});
test('v1.0.2 anthropic: strips markdown code fences, still enforces citations', async () => {
  const env = { ...base(), PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'legacy-ak' };
  const fenced = '```json\n' + JSON.stringify(good) + '\n```';
  const ok = await createHandler(data, async (url, init) => { assert.equal(init.headers['x-api-key'], 'legacy-ak'); return anthropicOut(fenced); })(req(), { ...env, OPENAI_MODEL: 'claude-haiku-4-5' });
  assert.equal(ok.status, 200);
  const bad = await createHandler(data, async () => anthropicOut('```json\n' + JSON.stringify({ ...good, citationIds: ['not-retrieved'] }) + '\n```'))(req(), { ...env, MODEL: 'claude-haiku-4-5' });
  assert.equal(bad.status, 502);
  const cut = await createHandler(data, async () => anthropicOut(JSON.stringify(good), 'max_tokens'))(req(), { ...env, MODEL: 'claude-haiku-4-5' });
  assert.equal(cut.status, 502);
});
test('v1.0.2 anthropic: inferred when only ANTHROPIC_API_KEY is set', async () => {
  let url;
  const r = await createHandler(data, async (u) => { url = u; return anthropicOut(JSON.stringify(good)); })(req(), { ...base(), ANTHROPIC_API_KEY: 'x', MODEL: 'claude-haiku-4-5' });
  assert.equal(r.status, 200); assert.equal(url, 'https://api.anthropic.com/v1/messages');
});
test('v1.0.2 openai-compatible: API_BASE_URL/chat/completions with Bearer auth and JSON output', async () => {
  let seen;
  const handle = createHandler(data, async (url, init) => { seen = { url, headers: init.headers, body: JSON.parse(init.body) }; return chatOut('```\n' + JSON.stringify(good) + '\n```'); });
  const r = await handle(req(), { ...base(), PROVIDER: 'openai-compatible', API_BASE_URL: 'https://api.example-provider.com/v1/', API_KEY: 'ck', MODEL: 'cheap-model' });
  assert.equal(r.status, 200);
  assert.equal(seen.url, 'https://api.example-provider.com/v1/chat/completions');
  assert.equal(seen.headers.Authorization, 'Bearer ck');
  assert.equal(seen.body.model, 'cheap-model');
  assert.equal(seen.body.response_format.type, 'json_object');
  assert.deepEqual((await r.json()).citations.map(c => c.id), ['card-declined']);
});
test('v1.0.2 openai-compatible: API_BASE_URL alone selects it; legacy OPENAI_API_KEY/OPENAI_MODEL work', async () => {
  let url;
  const r = await createHandler(data, async (u, init) => { url = u; assert.equal(init.headers.Authorization, 'Bearer test-only'); assert.equal(JSON.parse(init.body).model, 'test-model'); return chatOut(JSON.stringify(good)); })(req(), { ...base(), API_BASE_URL: 'https://compat.example/v1', OPENAI_API_KEY: 'test-only', OPENAI_MODEL: 'test-model' });
  assert.equal(r.status, 200); assert.equal(url, 'https://compat.example/v1/chat/completions');
});
test('v1.0.2 openai-compatible: rejects bad citations, truncation, refusal, non-https base', async () => {
  const env = { ...base(), PROVIDER: 'openai-compatible', API_BASE_URL: 'https://compat.example/v1', API_KEY: 'ck', MODEL: 'm' };
  for (const provider of [
    async () => chatOut(JSON.stringify({ ...good, citationIds: ['forged'] })),
    async () => chatOut(JSON.stringify({ ...good, citationIds: [] })),
    async () => chatOut(JSON.stringify(good), 'length'),
    async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { refusal: 'No', content: null } }] })),
    async () => chatOut('not json'),
  ]) assert.equal((await createHandler(data, provider)(req(), env)).status, 502);
  let calls = 0;
  const r = await createHandler(data, () => { calls++; })(req(), { ...env, API_BASE_URL: 'http://compat.example/v1' });
  assert.equal(r.status, 503); assert.equal(calls, 0);
});
test('v1.0.2 backwards compatible: legacy OpenAI env still uses Responses API', async () => {
  let url;
  const r = await createHandler(data, async (u, init) => { url = u; assert.equal(init.headers.Authorization, 'Bearer test-only'); return output(good); })(req(), env());
  assert.equal(r.status, 200); assert.equal(url, 'https://api.openai.com/v1/responses');
});
test('v1.0.2 openai: explicit PROVIDER=openai with API_KEY and MODEL', async () => {
  let url;
  const r = await createHandler(data, async (u, init) => { url = u; assert.equal(init.headers.Authorization, 'Bearer nk'); assert.equal(JSON.parse(init.body).model, 'gpt-4.1-mini'); return output(good); })(req(), { ...base(), PROVIDER: 'openai', API_KEY: 'nk', MODEL: 'gpt-4.1-mini' });
  assert.equal(r.status, 200); assert.equal(url, 'https://api.openai.com/v1/responses');
});
test('v1.0.2 missing key, unknown provider or missing model fails closed before provider', async () => {
  let calls = 0; const handle = createHandler(data, () => { calls++; });
  for (const e of [
    { ...base(), PROVIDER: 'anthropic', MODEL: 'claude-haiku-4-5' },
    { ...base(), PROVIDER: 'anthropic', OPENAI_API_KEY: 'wrong-provider-key', MODEL: 'claude-haiku-4-5' },
    { ...base(), PROVIDER: 'openai', MODEL: 'gpt-4.1-mini' },
    { ...base(), PROVIDER: 'openai-compatible', API_BASE_URL: 'https://compat.example/v1', MODEL: 'm' },
    { ...base(), PROVIDER: 'something-else', API_KEY: 'k', MODEL: 'm' },
    { ...base(), PROVIDER: 'anthropic', API_KEY: 'k' },
  ]) assert.equal((await handle(req(), e)).status, 503);
  assert.equal(calls, 0);
});
test('v1.0.2 origin rejection applies to every provider', async () => {
  let calls = 0; const handle = createHandler(data, () => { calls++; });
  for (const PROVIDER of ['anthropic', 'openai', 'openai-compatible']) {
    const r = await handle(req({}, { headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' } }), { ...base(), PROVIDER, API_KEY: 'k', MODEL: 'm', API_BASE_URL: 'https://compat.example/v1' });
    assert.equal(r.status, 403);
  }
  assert.equal(calls, 0);
});
test('v1.0.2 provider errors never leak key or upstream body', async () => {
  const env = { ...base(), PROVIDER: 'anthropic', API_KEY: 'secret-ak', MODEL: 'm' };
  for (const provider of [async () => new Response('diag secret-ak', { status: 401 }), async () => { throw new Error('secret-ak'); }, async () => new Response('x'.repeat(65000))]) {
    const r = await createHandler(data, provider)(req(), env);
    assert.equal(r.status, 502); assert.ok(!(await r.text()).includes('secret-ak'));
  }
});
