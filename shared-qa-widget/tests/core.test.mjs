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

// ---- Regression tests for Maria's review (communication-dashboard PR #1, issuecomment-8004870707) ----
import { accentPalette, contrastRatio, stem } from '../core.js';
const configOf = name => JSON.parse(readFileSync(new URL(`../fixtures/${name}/config.json`, import.meta.url)));
const idOf = r => (r.fallback ? 'FALLBACK' : r.citations[0].id);

test('Maria 1: qualified questions do not borrow an answer with a different scope', () => {
  const k = fixture('small-biz-faq');
  for (const q of ['How long does shipping take to Canada?', 'how long does shipping take to canada?', 'shipping to canada', 'How long does shipping take to Germany?', 'How long does shipping take to the UK?']) assert.equal(idOf(staticAnswer(q, k)), 'FALLBACK', q);
  // The unscoped question still answers, and the approved answer states its scope.
  const plain = staticAnswer('How long does shipping take?', k);
  assert.equal(idOf(plain), 'shipping-times');
  assert.match(plain.answer, /domestic shipping within the United States only/i);
  assert.match(plain.answer, /does not cover international shipping/i);
  // Résumé role/date qualifiers: a year the entry does not mention falls back.
  const r = fixture('resume');
  assert.equal(idOf(staticAnswer('Tell me about Atlas', r)), 'project-atlas');
  assert.equal(idOf(staticAnswer('What did you build at Atlas in 2020?', r)), 'FALLBACK');
});
test('Maria 2: natural plural and late-order variants match without new overmatches', () => {
  const k = fixture('small-biz-faq');
  assert.equal(stem('refunds'), 'refund'); assert.equal(stem('orders'), 'order'); assert.equal(stem('policies'), 'policy');
  assert.equal(stem('business'), 'business'); assert.equal(stem('atlas'), 'atlas');
  for (const q of ['Do you offer refunds?', 'Can I get a refund?', 'refunds']) assert.equal(idOf(staticAnswer(q, k)), 'returns', q);
  for (const q of ['Where is my order, it is late', 'Is my order late?', 'Where are my orders?']) assert.equal(idOf(staticAnswer(q, k)), 'order-tracking', q);
  assert.equal(idOf(staticAnswer('return an item', k)), 'returns');
  // Previously correct fallbacks stay fallbacks.
  for (const q of ['How much does shipping cost?', 'Do you ship internationally?', 'Who won the lunar chess championship?']) assert.equal(staticAnswer(q, k).fallback, true, q);
  assert.equal(staticAnswer('What salary do you want?', fixture('resume')).fallback, true);
  assert.equal(idOf(staticAnswer('Can I return a custom order?', k)), 'returns');
});
test('Maria 3: optional eyebrow and headingLevel validate, invalid values fail', () => {
  const c = configOf('resume');
  assert.equal(validateConfig({ ...c, eyebrow: '', headingLevel: 3 }).headingLevel, 3);
  assert.equal(validateConfig({ ...c, eyebrow: 'Ask me anything' }).eyebrow, 'Ask me anything');
  for (const bad of [{ headingLevel: 0 }, { headingLevel: 7 }, { headingLevel: '2' }, { eyebrow: 5 }, { eyebrow: 'x'.repeat(81) }]) assert.throws(() => validateConfig({ ...c, ...bad }));
});
test('Maria 5: accent palette derives button and link colors with 4.5:1 contrast', () => {
  for (const accent of ['#355b46', '#1f3a93', '#f2d16b', '#ffffff', '#000000', '#d6336c', '#7fb3d5']) {
    const p = accentPalette(accent);
    assert.equal(p.accent, accent);
    assert.ok(contrastRatio(p.button, p.onAccent) >= 4.5, accent + ' button');
    assert.ok(contrastRatio(p.link, '#f7f5ee') >= 4.5, accent + ' link');
  }
  assert.equal(accentPalette('#1f3a93').button, '#1f3a93');
});
test('Maria 8: résumé fallback speaks as one person', () => {
  assert.match(configOf('resume').fallbackText, /contact me/);
  assert.doesNotMatch(configOf('resume').fallbackText, /contact us/);
});
