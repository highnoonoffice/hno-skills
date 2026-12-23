// Shared by the browser and worker. No network or DOM dependencies.
const STOP = new Set('a an the of to for in on at is are was were do does did what how why when where can could would should i my me you your our we it this that with and or about tell please have has get'.split(' '));
export function tokens(text) {
  return [...new Set(String(text).normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])].filter(t => t.length > 1 && !STOP.has(t));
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
  return c;
}
export function retrieve(question, knowledge, limit = 3) {
  const query = tokens(question);
  if (!query.length || query.length > 80) return [];
  const normalized = question.trim().toLowerCase().replace(/[?!.]+$/g, '');
  return knowledge.entries.filter(e => e.status === 'approved' && e.source.type !== 'unknown').map(entry => {
    const title = new Set(tokens(entry.title));
    const tags = new Set(tokens(entry.tags.join(' ')));
    const questions = new Set(tokens((entry.questions || []).join(' ')));
    const answer = new Set(tokens(entry.answer));
    const matched = query.filter(t => title.has(t) || tags.has(t) || questions.has(t) || answer.has(t));
    const strong = query.filter(t => title.has(t) || tags.has(t) || questions.has(t));
    const exact = (entry.questions || []).some(q => q.trim().toLowerCase().replace(/[?!.]+$/g, '') === normalized);
    const coverage = matched.length / query.length;
    const score = query.reduce((n, t) => n + (title.has(t) ? 4 : 0) + (tags.has(t) ? 4 : 0) + (questions.has(t) ? 3 : 0) + (answer.has(t) ? 1 : 0), 0) + (exact ? 100 : 0);
    // Conservative lexical threshold, not semantic confidence. Long questions
    // with one incidental matching word should not yield a policy answer.
    return { entry, score, accepted: exact || (strong.length > 0 && coverage >= 0.6 && score >= 3) };
  }).filter(x => x.accepted).sort((a, b) => b.score - a.score || a.entry.id.localeCompare(b.entry.id)).slice(0, limit).map(x => x.entry);
}
export function citation(entry) { return { id: entry.id, title: entry.title }; }
export function staticAnswer(question, knowledge) {
  const entries = retrieve(question, knowledge, 1);
  return entries.length ? { mode: 'static', answer: entries[0].answer, citations: entries.map(citation), fallback: false } : { mode: 'static', answer: '', citations: [], fallback: true };
}
