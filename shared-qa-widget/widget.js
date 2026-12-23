import { validateConfig, validateKnowledge, staticAnswer, safeUrl, accentPalette } from './core.js';

const styleUrl = new URL('./widget.css', import.meta.url).href;
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
async function loadJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000), credentials: 'omit' });
  if (!response.ok) throw new Error('Data unavailable');
  const text = await response.text();
  if (text.length > 3000000) throw new Error('File too large');
  return JSON.parse(text);
}
export async function mountWidget(host, configUrl, knowledgeUrl) {
  const root = host.shadowRoot || host.attachShadow({ mode: 'open' });
  const css = el('link'); css.rel = 'stylesheet'; css.href = styleUrl;
  const shell = el('section', undefined, 'shell');
  const loading = el('p', 'Loading your knowledge file…'); loading.setAttribute('role', 'status');
  shell.append(loading); root.replaceChildren(css, shell);
  try {
    const [config, knowledge] = await Promise.all([loadJson(configUrl).then(validateConfig), loadJson(knowledgeUrl).then(validateKnowledge)]);
    const palette = accentPalette(config.accentColor);
    shell.style.setProperty('--qa-accent', palette.accent);
    shell.style.setProperty('--qa-button', palette.button);
    shell.style.setProperty('--qa-on-accent', palette.onAccent);
    shell.style.setProperty('--qa-link', palette.link);
    // Embedded in a host page that usually has its own h1, so default to h2.
    const heading = el(`h${config.headingLevel ?? 2}`, config.title, 'title');
    const eyebrow = config.eyebrow ?? 'A little more context';
    shell.replaceChildren(...(eyebrow.trim() ? [el('p', eyebrow, 'eyebrow')] : []), heading, el('p', config.subtitle, 'subtitle'));
    const form = el('form'); const label = el('label', 'Ask a question'); label.htmlFor = 'qa-question';
    const row = el('div', undefined, 'ask'); const input = el('input');
    input.id = 'qa-question'; input.name = 'question'; input.type = 'text'; input.required = true; input.maxLength = 500; input.autocomplete = 'off'; input.placeholder = config.placeholder;
    const submit = el('button', 'Ask', 'submit'); submit.type = 'submit'; row.append(input, submit); form.append(label, row);
    const pills = el('div', undefined, 'pills'); pills.setAttribute('aria-label', 'Suggested questions');
    for (const question of config.starterQuestions) {
      const pill = el('button', question); pill.type = 'button';
      pill.addEventListener('click', () => { input.value = question; form.requestSubmit(); }); pills.append(pill);
    }
    const result = el('section', undefined, 'answer'); result.setAttribute('aria-live', 'polite'); result.setAttribute('aria-atomic', 'true');
    result.append(el('p', config.mode === 'static' ? 'Choose a question or ask your own. Answers are matched from this knowledge file.' : 'AI-assisted answers use this knowledge file. Check the cited sources.', 'meta'));
    const contact = el('a', config.contact.label + ' ↗', 'contact'); contact.href = config.contact.url; contact.rel = 'noopener noreferrer';
    const details = el('details'); details.append(el('summary', 'Explore the source entries'));
    const entryNodes = new Map();
    for (const entry of knowledge.entries.filter(e => e.status === 'approved' && e.source.type !== 'unknown')) {
      const section = el('section', undefined, 'entry'); section.id = `entry-${entry.id}`; section.tabIndex = -1;
      const meta = el('p', `${entry.id} · ${entry.source.label}`, 'meta');
      const sourceUrl = entry.source.url === undefined ? null : safeUrl(entry.source.url);
      if (sourceUrl) {
        meta.append(' · ');
        const link = el('a', 'Source ↗'); link.href = sourceUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
        link.setAttribute('aria-label', `Source for ${entry.title} (opens in a new tab)`);
        meta.append(link);
      }
      section.append(el('h3', entry.title), el('p', entry.answer), meta);
      details.append(section); entryNodes.set(entry.id, section);
    }
    shell.append(form, pills, result, contact, details);
    let requestId = 0;
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const question = input.value.trim(); if (!question) return;
      const current = ++requestId;
      result.setAttribute('aria-busy', 'true'); submit.disabled = true;
      result.replaceChildren(el('p', 'Looking through the knowledge file…'));
      let answer = staticAnswer(question, knowledge), unavailable = false;
      if (config.mode === 'byok') {
        try {
          const response = await fetch(config.workerUrl, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }), signal: AbortSignal.timeout(18000) });
          if (!response.ok) throw new Error('Worker unavailable');
          const data = await response.json();
          if (typeof data.answer !== 'string' || data.answer.length > 8000 || typeof data.fallback !== 'boolean' || !Array.isArray(data.citations) || data.citations.some(c => !entryNodes.has(c.id)) || (!data.fallback && !data.citations.length)) throw new Error('Invalid answer');
          answer = data;
        } catch { unavailable = true; }
      }
      if (current !== requestId) return;
      result.removeAttribute('aria-busy'); submit.disabled = false;
      const resultHeading = el('h3', answer.fallback ? 'Let’s connect you with a person' : answer.mode === 'byok' ? 'AI-assisted answer' : 'From the knowledge file');
      resultHeading.tabIndex = -1;
      result.replaceChildren(resultHeading, el('p', answer.fallback ? config.fallbackText : answer.answer));
      if (unavailable) result.append(el('p', 'AI mode is unavailable. Showing the local knowledge-file match instead.', 'meta'));
      const sources = el('div', undefined, 'sources');
      for (const cite of answer.citations) {
        const entry = knowledge.entries.find(e => e.id === cite.id);
        const a = el('a', `${entry.id} · ${entry.title}`); a.href = `#entry-${entry.id}`; a.dataset.entryId = entry.id;
        a.addEventListener('click', event => { event.preventDefault(); details.open = true; entryNodes.get(entry.id).focus(); entryNodes.get(entry.id).scrollIntoView({ block: 'nearest' }); }); sources.append(a);
      }
      result.append(sources);
      if (!answer.fallback) result.append(el('p', answer.mode === 'byok' ? 'Generated from the cited entries. Verify important details with the source or contact.' : 'Exact source text · keyword match, not a generated answer.', 'meta'));
      // Bring the answer into view (it renders below the pills, often off-screen
      // on mobile or mid-page embeds) and move keyboard/screen-reader focus to it.
      resultHeading.focus({ preventScroll: true });
      const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      result.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
    });
  } catch {
    shell.replaceChildren(el('h2', 'This Q&A is temporarily unavailable'), el('p', 'The configuration or knowledge file could not be loaded. Please contact the site owner.'));
  }
}
// Module scripts can be cached and embedded more than once; each marker mounts once.
for (const script of document.querySelectorAll('script[data-qa-widget]:not([data-qa-mounted])')) {
  script.dataset.qaMounted = 'true';
  const host = el('div'); host.setAttribute('data-qa-host', '');
  // A head/code-injection script has no visible insertion point. Module
  // execution is deferred until parsing completes, so body exists here.
  if (document.head.contains(script)) document.body.append(host);
  else script.before(host);
  const base = new URL('.', script.src || document.baseURI);
  mountWidget(host, new URL(script.dataset.config || 'config.json', base), new URL(script.dataset.knowledge || 'knowledge.json', base));
}
