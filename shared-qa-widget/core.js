// Shared by the browser and worker. No network or DOM dependencies.
const STOP = new Set('a an the of to for in on at is are was were do does did what how why when where can could would should i my me you your our we it this that with and or about tell please have has get offer offers offered'.split(' '));
// Light plural normalization so "refunds" matches the tag "refund" and
// "orders" matches "order". Applied identically to questions and entries.
export function stem(token) {
  if (/^[0-9]+$/.test(token) || token.length <= 3) return token;
  if (token.length > 4 && token.endsWith('ies')) return token.slice(0, -3) + 'y';
  if (/(ss|us|is|as|os)$/.test(token)) return token;
  if (/(ches|shes|xes|zes|sses)$/.test(token)) return token.slice(0, -2);
  if (token.endsWith('s')) return token.slice(0, -1);
  return token;
}
export function tokens(text) {
  return [...new Set((String(text).normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(t => t.length > 1 && !STOP.has(t)).map(stem))];
}
// Words that mark an entry as a narrower exception to a general policy.
const EXCEPTION = new Set(['custom', 'exclusion', 'excluded', 'exception', 'exclude', 'final']);
const rawWords = text => String(text).normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
const entryText = e => [e.title, e.tags.join(' '), (e.questions || []).join(' '), e.answer].join(' ');
const answerable = e => e.status === 'approved' && e.source.type !== 'unknown';
// Terms that only unapproved (draft/unknown) entries use are known gaps in
// the file, e.g. "Canada" in an unconfirmed international-shipping entry.
function gapTerms(knowledge) {
  const approved = new Set(), gaps = new Set();
  for (const e of knowledge.entries) for (const t of tokens(entryText(e))) (answerable(e) ? approved : gaps).add(t);
  return new Set([...gaps].filter(t => !approved.has(t)));
}
// Scope qualifiers: a capitalized word (place, company, product, team) that is
// not the first word of the question or of a sentence, or a year.
function qualifiers(question) {
  const text = String(question).normalize('NFKC');
  const out = new Set();
  for (const m of text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)) {
    const word = m[0];
    const before = text.slice(0, m.index).trimEnd();
    const sentenceStart = before === '' || /[.!?:;]$/.test(before);
    if (/^\d{4}$/.test(word)) out.add(word);
    else if (!sentenceStart && /^\p{Lu}/u.test(word)) for (const t of tokens(word)) out.add(t);
  }
  return out;
}
function string(value, name, max = 4000) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`Invalid ${name}`);
}
function strings(value, name, maxItems, maxLength) {
  if (!Array.isArray(value) || value.length > maxItems) throw new Error(`Invalid ${name}`);
  value.forEach(x => string(x, name, maxLength));
}
export function safeUrl(value, contact = false) {
  try {
    const url = new URL(value);
    return (['https:', 'http:'].includes(url.protocol) || (contact && url.protocol === 'mailto:')) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
export function validateKnowledge(data) {
  if (data?.schemaVersion !== 1 || !Array.isArray(data.entries) || data.entries.length > 500) throw new Error('Invalid knowledge schema');
  const ids = new Set();
  for (const e of data.entries) {
    if (!e || typeof e.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.id) || e.id.length > 80 || ids.has(e.id)) throw new Error('Invalid or duplicate entry ID');
    ids.add(e.id);
    string(e.title, 'title', 160); string(e.answer, 'answer');
    strings(e.tags, 'tags', 30, 80); strings(e.questions ?? [], 'questions', 20, 500);
    if (!['approved', 'unknown', 'draft'].includes(e.status) || !['document', 'interview', 'unknown'].includes(e.source?.type)) throw new Error('Invalid entry status/source');
    string(e.source.label, 'source label', 200);
    if (e.source.url !== undefined && !safeUrl(e.source.url)) throw new Error('Invalid source URL');
  }
  return data;
}
export function validateConfig(c) {
  if (c?.schemaVersion !== 1 || !['static', 'byok'].includes(c.mode)) throw new Error('Invalid config');
  for (const key of ['title', 'subtitle', 'placeholder', 'fallbackText']) string(c[key], key, key === 'fallbackText' ? 500 : 200);
  if (!/^#[0-9a-f]{6}$/i.test(c.accentColor)) throw new Error('Invalid accent color');
  strings(c.starterQuestions, 'starter questions', 4, 500);
  string(c.contact?.label, 'contact label', 100);
  if (!safeUrl(c.contact.url, true)) throw new Error('Invalid contact URL');
  if (c.mode === 'byok' && !safeUrl(c.workerUrl)) throw new Error('Invalid worker URL');
  if (c.eyebrow !== undefined && (typeof c.eyebrow !== 'string' || c.eyebrow.length > 80)) throw new Error('Invalid eyebrow');
  if (c.headingLevel !== undefined && ![1, 2, 3, 4, 5, 6].includes(c.headingLevel)) throw new Error('Invalid heading level');
  return c;
}
export function retrieve(question, knowledge, limit = 3) {
  const query = tokens(question);
  if (!query.length || query.length > 80) return [];
  const normalized = question.trim().toLowerCase().replace(/[?!.]+$/g, '');
  const gaps = gapTerms(knowledge);
  const qualified = [...qualifiers(question)];
  const asked = new Set(rawWords(question).map(stem));
  return knowledge.entries.filter(answerable).map(entry => {
    const title = new Set(tokens(entry.title));
    const tags = new Set(tokens(entry.tags.join(' ')));
    const questions = new Set(tokens((entry.questions || []).join(' ')));
    const answer = new Set(tokens(entry.answer));
    const everything = new Set([...title, ...tags, ...questions, ...answer]);
    const matched = query.filter(t => everything.has(t));
    const strong = query.filter(t => title.has(t) || tags.has(t) || questions.has(t));
    const exact = (entry.questions || []).some(q => q.trim().toLowerCase().replace(/[?!.]+$/g, '') === normalized);
    const coverage = matched.length / query.length;
    const score = query.reduce((n, t) => n + (title.has(t) ? 4 : 0) + (tags.has(t) ? 4 : 0) + (questions.has(t) ? 3 : 0) + (answer.has(t) ? 1 : 0), 0) + (exact ? 100 : 0);
    // Plural stemming can tie a general entry with its exception entry
    // ("returns"). Unless the visitor asked about the exception, prefer the
    // general entry.
    const asksException = query.some(t => EXCEPTION.has(t));
    const exceptionEntry = [...title, ...tags].some(t => EXCEPTION.has(t));
    const tieBreak = !asksException && exceptionEntry ? 1 : 0;
    // Scope guard: never borrow an answer when the question names a known gap
    // (a term only unapproved entries mention) or a qualifier such as a place,
    // organization or year that this entry does not cover. Falling back to the
    // contact is safer than an exact quote whose scope the visitor did not ask for.
    const allRaw = new Set(rawWords(entryText(entry)));
    const outOfScope = (!exact && query.some(t => gaps.has(t) && !everything.has(t)))
      || qualified.some(t => !everything.has(t))
      || [...asked].some(t => gaps.has(t) && !allRaw.has(t) && !everything.has(t));
    // Conservative lexical threshold, not semantic confidence. Long questions
    // with one incidental matching word should not yield a policy answer.
    return { entry, score, tieBreak, accepted: !outOfScope && (exact || (strong.length > 0 && coverage >= 0.6 && score >= 3)) };
  }).filter(x => x.accepted).sort((a, b) => b.score - a.score || a.tieBreak - b.tieBreak || a.entry.id.localeCompare(b.entry.id)).slice(0, limit).map(x => x.entry);
}
export function citation(entry) { return { id: entry.id, title: entry.title }; }
export function staticAnswer(question, knowledge) {
  const entries = retrieve(question, knowledge, 1);
  return entries.length ? { mode: 'static', answer: entries[0].answer, citations: entries.map(citation), fallback: false } : { mode: 'static', answer: '', citations: [], fallback: true };
}

// Accent palette: button, link and eyebrow colors derived from accentColor
// with WCAG contrast guards (4.5:1 for text).
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const toHex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
function luminance(color) {
  const [r, g, b] = rgb(color).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const mix = (color, target, amount) => rgb(color).map((v, i) => v + (target[i] - v) * amount);
export function accentPalette(accent, background = '#f7f5ee') {
  const base = /^#[0-9a-f]{6}$/i.test(accent) ? accent.toLowerCase() : '#355b46';
  let button = base;
  for (let i = 0; i < 20 && Math.max(contrastRatio(button, '#ffffff'), contrastRatio(button, '#1b1f1c')) < 4.5; i++) button = toHex(mix(button, [0, 0, 0], 0.1));
  const onAccent = contrastRatio(button, '#ffffff') >= contrastRatio(button, '#1b1f1c') ? '#ffffff' : '#1b1f1c';
  let link = base;
  for (let i = 0; i < 20 && contrastRatio(link, background) < 4.5; i++) link = toHex(mix(link, [0, 0, 0], 0.1));
  if (contrastRatio(link, background) < 4.5) { link = base; for (let i = 0; i < 20 && contrastRatio(link, background) < 4.5; i++) link = toHex(mix(link, [255, 255, 255], 0.1)); }
  return { accent: base, button, onAccent, link };
}
