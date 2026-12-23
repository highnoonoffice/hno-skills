// Optional development-only Playwright; the shipped widget has no dependencies.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = await import(process.env.QA_PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  try {
    let relative = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\/+/, '');
    if (!relative || relative.endsWith('/')) relative += 'index.html';
    const file = path.resolve(root, relative);
    if (!file.startsWith(root)) throw new Error('Outside root');
    const bytes = await readFile(file); res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'text/plain' }); res.end(bytes);
  } catch { res.writeHead(404); res.end('Not found'); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  for (const name of ['resume', 'small-biz-faq']) {
    await page.goto(`${base}/fixtures/${name}/`);
    await page.locator('input').waitFor();
    assert.equal(await page.locator('.pills button').count(), 4);
    await page.locator('.pills button').first().click();
    await page.locator('.sources a').waitFor();
    assert.ok(await page.locator('.sources a').first().getAttribute('data-entry-id'));
    await page.locator('.sources a').first().click();
    assert.equal(await page.locator('details').getAttribute('open'), '');
    await page.locator('input').fill('Who won the lunar chess championship?');
    await page.locator('input').press('Enter');
    await page.getByText('Let’s connect you with a person', { exact: true }).waitFor();
    assert.equal(await page.locator('.contact').isVisible(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await page.locator('.shell').evaluate(e => e.scrollWidth <= e.clientWidth), true);
    for (const button of await page.locator('button').all()) assert.ok((await button.boundingBox()).height >= 44);
    await page.locator('input').focus(); await page.keyboard.press('Tab');
    assert.equal(await page.locator('.submit').evaluate(e => e.matches(':focus-visible')), true);
    assert.notEqual(await page.locator('.submit').evaluate(e => getComputedStyle(e).outlineStyle), 'none');
    assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true);
    if (process.env.QA_SCREENSHOTS) {
      await mkdir(process.env.QA_SCREENSHOTS, { recursive: true });
      await page.goto(`${base}/fixtures/${name}/`); await page.locator('input').waitFor();
      await page.locator('.pills button').first().click(); await page.locator('.sources a').waitFor();
      await page.screenshot({ path: path.join(process.env.QA_SCREENSHOTS, `${name}-375.png`), fullPage: true });
    }
  }
  // Knowledge HTML must remain inert even when it looks executable.
  await page.route('**/fixtures/small-biz-faq/knowledge.json', async route => {
    const data = JSON.parse(await readFile(path.join(root, 'fixtures/small-biz-faq/knowledge.json'), 'utf8'));
    data.entries.find(e => e.id === 'card-declined').answer = '<img src=x onerror="window.XSS=1"><script>window.XSS=1</script>';
    await route.fulfill({ json: data });
  });
  await page.goto(`${base}/fixtures/small-biz-faq/`); await page.getByRole('button', { name: 'My card was declined.' }).click();
  await page.locator('.sources a').waitFor();
  assert.ok((await page.locator('.answer').textContent()).includes('<img'));
  assert.equal(await page.locator('.answer img, .answer script').count(), 0);
  assert.equal(await page.evaluate(() => window.XSS), undefined);
  await page.unroute('**/fixtures/small-biz-faq/knowledge.json');
  // Provider outage gracefully degrades to a labeled local match.
  await page.route('**/fixtures/small-biz-faq/config.json', async route => {
    const config = JSON.parse(await readFile(path.join(root, 'fixtures/small-biz-faq/config.json'), 'utf8'));
    config.mode = 'byok'; config.workerUrl = `${base}/ask`;
    await route.fulfill({ json: config });
  });
  await page.route('**/ask', route => route.fulfill({ status: 503, json: { error: 'unavailable' } }));
  await page.goto(`${base}/fixtures/small-biz-faq/`); await page.getByRole('button', { name: 'My card was declined.' }).click();
  await page.getByText('AI mode is unavailable. Showing the local knowledge-file match instead.').waitFor();
  assert.equal(await page.locator('.sources a').getAttribute('data-entry-id'), 'card-declined');
  await page.unroute('**/fixtures/small-biz-faq/config.json');
  await page.unroute('**/ask');
  // Two embeds share one cached module, with styles isolated from the host.
  await page.route('**/embed-check', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>button{font-size:80px!important}body{margin:16px}</style><script type="module" src="${base}/widget.js" data-qa-widget data-config="./fixtures/resume/config.json" data-knowledge="./fixtures/resume/knowledge.json"></script><script type="module" src="${base}/widget.js" data-qa-widget data-config="./fixtures/small-biz-faq/config.json" data-knowledge="./fixtures/small-biz-faq/knowledge.json"></script>` }));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${base}/embed-check`);
  await page.getByRole('heading', { name: 'More than a résumé.' }).waitFor();
  await page.getByRole('heading', { name: 'A good question deserves a clear answer.' }).waitFor();
  assert.equal(await page.locator('[data-qa-host]').count(), 2);
  assert.notEqual(await page.locator('.submit').first().evaluate(e => getComputedStyle(e).fontSize), '80px');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  if (process.env.QA_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.QA_SCREENSHOTS, 'both-desktop.png'), fullPage: true });
  assert.deepEqual(errors, []);
  console.log('Browser PASS: both 375px fixtures, starter pills, exact citation navigation, no-match/contact, keyboard focus/submit, tap targets, reduced motion, inert HTML, BYOK outage fallback, two simultaneous desktop embeds and host-style isolation.');
} finally {
  await browser?.close(); await new Promise(resolve => server.close(resolve));
}
