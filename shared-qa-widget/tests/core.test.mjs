import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateKnowledge, validateConfig, retrieve, staticAnswer, safeUrl } from '../core.js';
const fixture = name => JSON.parse(readFileSync(new URL(`../fixtures/${name}/knowledge.json`, import.meta.url)));
for (const name of ['resume', 'small-biz-faq']) {
  test(`${name}: valid fixture and all starter pills have cited exact source answers`, () => {
    const k = validateKnowledge(fixture(name));
    const c = validateConfig(JSON.parse(readFileSync(new URL(`../fixtures/${name}/config.json`, import.meta.url))));
    for (const q of c.starterQuestions) {
      const result = staticAnswer(q, k);
      assert.equal(result.fallback, false, q);
      const source = k.entries.find(e => e.id === result.citations[0].id);
      assert.equal(result.answer, source.answer);
      assert.equal(result.citations[0].title, source.title);
    }
  });
}
test('unrelated and incidental-word questions fall back', () => {
  for (const q of ['Who won the lunar chess championship?', 'What is the meaning of life?', 'Can your shipping company build a nuclear submarine for my birthday?', 'the and a']) assert.deepEqual(retrieve(q, fixture('small-biz-faq')), [], q);
});
test('unknown and draft entries never answer', () => {
  assert.equal(staticAnswer('What salary do you want?', fixture('resume')).fallback, true);
  assert.equal(staticAnswer('Do you ship internationally?', fixture('small-biz-faq')).fallback, true);
});
test('duplicates, unsafe links, malformed sources and oversized entries fail validation', () => {
  const k = fixture('resume'); k.entries.push(k.entries[0]); assert.throws(() => validateKnowledge(k));
  for (const mutate of [e => e.source.url = 'javascript:alert(1)', e => e.source.type = 'invented', e => e.answer = 'x'.repeat(4001), e => e.tags = 'tag', e => e.id = '<script>']) {
    const data = fixture('resume'); mutate(data.entries[0]); assert.throws(() => validateKnowledge(data));
  }
  assert.equal(safeUrl('javascript:alert(1)', true), null);
  assert.equal(safeUrl('https://user:pass@example.com'), null);
});
test('matching is deterministic and query order does not change rank', () => {
  const k = fixture('small-biz-faq');
  assert.equal(retrieve('card declined', k)[0].id, 'card-declined');
  assert.equal(retrieve('declined card', k)[0].id, 'card-declined');
});
