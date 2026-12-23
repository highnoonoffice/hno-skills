# Shared Q&A widget

One small widget for two kinds of useful conversation: a résumé with context, or a business FAQ with real policies. Change the two JSON files; keep the same zero-dependency frontend. Deploy the included **BYOK Cloudflare Worker** (`worker.js`; works with Anthropic, OpenAI, or any OpenAI-compatible provider) for live, synthesized, cited answers over your knowledge file; **static mode** works out of the box for instant local preview and automatic outage fallback if the worker or API credits are unavailable.

This is the engine contribution for the two kits, not a complete commercial release. Interview packs, independent UX review, buyer packaging and launch approval are separate deliverables. Demo identities, policies and contacts are fictional. Replace them before publishing.

## Try it

Upload this directory to an HTTP(S) static host and open `index.html`. For a local preview, run `python3 -m http.server 8080` here and open `http://localhost:8080`. Opening `index.html` with `file://` will not work: browser module/fetch security requires an HTTP server.

- `fixtures/resume/`: experience, outcomes and lessons.
- `fixtures/small-biz-faq/`: orders, billing, shipping and returns.

Both pages import the **exact same** `widget.js`, `widget.css` and `core.js`. There are no product-specific branches in the engine. All engine code is shared; an “80% of the final kits” claim cannot be measured until interview packs and packaging exist.

## Make it yours

1. Copy your preferred fixture's `config.json` and `knowledge.json` into this directory, replacing the demo files.
2. Edit the title, subtitle, accent, question placeholder, up to four starter questions and contact link in `config.json`. Leave `mode` as `static` while previewing locally, then switch to `byok` once your Cloudflare Worker is deployed. `accentColor` colors the answer rule, the Ask button, links and the eyebrow; text colors are chosen automatically to keep at least 4.5:1 contrast. Two optional fields: `eyebrow` (the small label above the title, default "A little more context"; set `""` to remove it) and `headingLevel` (1–6, default 2, so an embedded widget does not add a second `h1` to your page).
3. Fill `knowledge.json` with owner-reviewed entries. Use question variants in `questions`, concise `tags`, and complete plain-text answers. Preserve qualifications and exceptions.

   **State scope in the answer text.** Every approved answer should say what it covers and what it does not, for example "Domestic shipping within the United States only" or "For the Atlas project, 2023–2024". A keyword match returns the exact answer, so a visitor who adds a qualifier ("…to Canada?", "…in your 2019 role?") must still see the limit in the text. Keep topics you have not confirmed as `draft` or `unknown` entries and name the specific terms involved (countries, roles, dates) in their questions or tags: the matcher treats terms that only unapproved entries mention as known gaps and falls back to contact instead of borrowing a neighbouring answer. It also falls back when a question names a capitalized place, organization or year in mid-sentence that the matched entry does not mention. Simple plurals are normalized (`refunds` matches `refund`), but adding common variants to `questions` is still the most reliable way to catch natural phrasing.
4. Run `node validate.mjs` (Node 22+) if available. The browser and worker also enforce the runtime contract. Formal schemas are in `schemas/`.
5. Ask ten hard questions, including unknowns, exceptions and contradictory phrasing. Check every answer against the source and confirm the contact link. Publish only owner-approved content.

Minimal entry:

```json
{
  "id": "shipping-times",
  "title": "Shipping times",
  "questions": ["How long does shipping take?"],
  "tags": ["shipping", "delivery"],
  "answer": "Orders leave our studio within 2 business days.",
  "status": "approved",
  "source": {"type": "interview", "label": "Owner interview, reviewed December 2026"}
}
```

The file wraps these entries in `{"schemaVersion":1,"entries":[...]}`. IDs must be unique lowercase letters/digits separated by hyphens. Required entry fields: `id`, `title`, `tags`, `answer`, `status`, `source`. Optional `questions` is an array; optional `source.url` is HTTP(S) and, when present, is shown as a Source link on that entry under “Explore the source entries”. Source types: `document`, `interview`, `unknown`. Statuses: `approved`, `draft`, `unknown`. Only approved entries with a non-unknown source can answer. A confidence annotation never replaces owner approval.

**All files served to the browser are public**, including draft/unknown entries excluded from matching. Do not ship private transcripts, customer details, card data, credentials, unapproved personal facts or confidential draft material. Remove them before upload. Source metadata is attribution, not independent fact verification.

## Embed on an existing page

Host the engine assets and JSON on your static host. Add this in an HTML block (or page-specific code injection placed where the widget should appear):

```html
<script type="module"
  src="https://YOUR-ASSET-HOST.example/widget.js"
  data-qa-widget
  data-config="./config.json"
  data-knowledge="./knowledge.json"></script>
```

Relative data paths resolve against the **script directory**, not the embedding page. Absolute URLs work too. Cross-origin hosting must allow browser CORS access to JS and JSON and serve JS as JavaScript. Keep `core.js` and `widget.css` alongside `widget.js`. Your site's CSP must permit these script/style/connect origins. No external font or analytics call is made.

Static hosts such as GitHub Pages, Cloudflare Pages or Vercel can serve the files without a build command. For Ghost, use a page HTML card rather than global footer injection unless you intend a widget on every page. Theme/CSP differences require a real-site check; these platforms have not all been tested live in this build.

Iframe fallback (host the full `index.html` and assets):

```html
<iframe src="https://YOUR-ASSET-HOST.example/index.html"
  title="Ask our knowledge file" width="100%" height="900"
  loading="lazy" style="border:0"></iframe>
```

The iframe can scroll for longer answers; adjust its height for your page. Do not use an opaque-origin sandbox with BYOK: the worker rejects `Origin: null`.

## How the two modes behave

**BYOK AI Worker (primary)** retrieves up to three approved entries on the worker, then asks the buyer's chosen model from their chosen provider (`PROVIDER`: `anthropic`, `openai` or `openai-compatible`; key in `API_KEY`, model in `MODEL`; legacy `OPENAI_API_KEY`/`OPENAI_MODEL` still work) to synthesize a grounded, cited answer. The shipped config defaults to Anthropic Claude Haiku (`claude-haiku-4-5`). Requests send only the visitor question; caller-provided entries are rejected. Citation IDs must belong to retrieved entries. Refusals, incomplete responses, invalid citations, timeouts and provider errors fail closed; the frontend falls back to a clearly labeled static result if the worker is unavailable. The worker never logs question bodies, model output or secrets.

**Static (local preview & automatic outage fallback)** uses conservative lexical scoring over titles, tags, question variants and answers, with light plural normalization and the scope guard described above. It displays one entry's exact answer, with an ID · title link that opens that source entry. It does not generate text or infer order status, job fit or policy exceptions. Exact text prevents generated fabrications, but a keyword match can still be irrelevant. Add explicit variants and test out-of-scope questions; unmatched questions show the configured contact fallback.

Citation validation establishes source membership, **not semantic entailment**. Model synthesis can still misinterpret a policy or follow adversarial wording despite instructions. Do not sell BYOK as zero-hallucination. Use static mode for exact approved policy text; verify important details with a human. No end-to-end paid model call was made for this build.

## How to get a safe, budget-capped API key

The BYOK AI Worker needs an API key from an AI provider. Bring whichever key you like: **Anthropic**, **OpenAI**, or **any provider with an OpenAI-compatible API**. You don't need an expensive top-tier model for this job. The worker gives the model a short question and up to three approved entries, so a small, cheap, fast model does it well.

**Recommended cheap models**

| Provider | Model name | Model ID to put in `wrangler.toml` |
| --- | --- | --- |
| Anthropic (recommended default) | Claude Haiku | `claude-haiku-4-5` |
| OpenAI | GPT-4.1 mini | `gpt-4.1-mini` |
| Any OpenAI-compatible provider | That provider's cheap small model | The model ID from that provider's docs, plus its `API_BASE_URL` |

These small models typically cost a fraction of a penny per question, so even a busy page usually costs well under a dollar a month. Check your provider's current pricing page for exact rates.

The idea is simple: give this widget **its own key with its own small budget**. If the key ever leaked or traffic spiked, the most it could spend is the cap you set, and your other projects and main account stay untouched.

1. **Create a dedicated project and key used ONLY for this widget.** Never reuse your personal key or a key another app uses.
   - **Anthropic:** sign in at the Anthropic Console (`console.anthropic.com`). Open **Settings**, then **Workspaces**, and create a workspace just for this widget (for example "QA widget"). Switch to that workspace, open **API keys**, click **Create key**, name it, and copy the key right away. Anthropic shows it only once.
   - **OpenAI:** sign in at the OpenAI Platform (`platform.openai.com`). Open **Settings**, then **Projects**, and create a project just for this widget. Inside that project, open **API keys**, click **Create new secret key**, name it, and copy the key right away.
   - **Another provider:** look for "projects", "workspaces" or separate API keys in its dashboard, and make one just for this widget.
2. **Set a hard monthly spend cap (for example $5/month) and turn off automatic reloads.**
   - **Anthropic:** in your widget's workspace, open **Settings**, then **Limits**, and set a monthly spend limit for that workspace. Under **Billing**, buy a small amount of prepaid credits and leave **auto-reload** turned **off**.
   - **OpenAI:** open your widget's project, then **Settings**, then **Limits**, and set a monthly budget with the hard limit enforced. Under **Billing**, use prepaid credits and turn **auto recharge** **off**.
   - **Another provider:** set a spend or budget limit on the key or project if it offers one, and keep auto top-up off.
   When the cap is reached, the provider stops answering and the widget automatically falls back to your approved static answers, so visitors still get an answer.
3. **Create a free Cloudflare account** at `dash.cloudflare.com` if you don't have one. The free Workers plan is enough for small sites, and this is where the worker runs.
4. **Store the key safely as a Cloudflare secret.** From this folder, run:

   ```sh
   wrangler secret put API_KEY
   ```

   Paste the key when prompted. **Never** put the key in HTML, `widget.js`, `config.json`, `knowledge.json`, `wrangler.toml`, or anywhere in your site's files, and never commit it to source control. Anyone who views your site can read those files.
5. **Tell the worker which provider you chose.** In `wrangler.toml`, uncomment the option for your provider and comment out the others: `PROVIDER = "anthropic"` with `MODEL = "claude-haiku-4-5"`, `PROVIDER = "openai"` with `MODEL = "gpt-4.1-mini"`, or `PROVIDER = "openai-compatible"` with that provider's `API_BASE_URL` and model ID.

Provider dashboards change their menus now and then. If a label has moved, look for the same idea: a separate workspace or project, its own API key, and a spending limit.

## Deploy: live AI answers with the BYOK AI Worker

This is a buyer-owned deployment on Cloudflare's free tier using your own API key (Anthropic, OpenAI, or any OpenAI-compatible provider); no service runs on the seller's account. API/Cloudflare usage is billed directly to the buyer's account; static mode remains available for local preview and automatic outage fallback without model calls.

### Option A (Recommended): Let your AI agent deploy this for you

You don't have to learn the command line to get live AI answers. Hand this kit to your AI agent (Claude Code, Codex, Cursor, OpenClaw, or any coding or desktop agent) and let it do the technical steps. You do only three things yourself: create two free-to-start accounts if you don't have them, sign in to Cloudflare in your own browser, and create one small, budget-capped API key.

#### 1. What accounts you need (just two)

| Account | What it's for | Cost |
| --- | --- | --- |
| **Cloudflare** (free) | Hosts the small AI worker that answers visitors' questions | Free Workers plan is enough for small sites |
| **An AI API account**: Anthropic, OpenAI, or any OpenAI-compatible provider | Gives the worker a small, cheap model to write answers from your approved `knowledge.json` | Pay per use; small models such as Claude Haiku or GPT-4.1 mini typically cost a fraction of a penny per question |

That's it. If you don't have one or both yet, **your agent can guide you through creating them**, one screen at a time, and then handle all the technical steps for you. Sign-up details for the budget-capped key are in **"How to get a safe, budget-capped API key"** above.

#### 2. How to give your agent safe, scoped permissions to run this for you

- **Keep the agent inside this kit.** Give it access to this kit folder only, plus your site's repository or host *if* you want it to publish the widget page for you. It doesn't need access to anything else on your computer or in your accounts.
- **Cloudflare: approve access in your browser, never in chat.** Let the agent run `npx wrangler login`. That opens Cloudflare's normal browser sign-in screen, where **you** sign in and approve Workers deploy access. The agent never sees your password. **Never paste your Cloudflare password (or a Cloudflare API token) into a chat.**
- **AI API key: you create it, and it's capped.** **You** create a dedicated project/key used only for this widget, set a hard monthly spend cap (for example $5/month), and turn automatic reloads/auto-recharge **off**. Then either paste the key directly into the `npx wrangler secret put API_KEY` terminal prompt, or hand that capped key to the agent **only** so it can store it as the worker secret.
  - Never give the agent your personal or main API key.
  - Never give it a card or key with no spending cap.
  - Never put the key in HTML, `widget.js`, `config.json`, `knowledge.json`, `wrangler.toml`, or source control.
- **If the cap is ever hit, the widget keeps working.** When the monthly cap is reached (or the provider has an outage), the widget automatically falls back to free static FAQ answers from `knowledge.json` instead of breaking, so visitors still get an answer.

#### 3. Copy-paste prompt: "Deploy this kit for me"

Paste this into your agent along with access to this kit folder:

```text
Deploy this kit for me.

1. Read README.md, wrangler.toml, config.json and knowledge.json in this kit folder. Work only inside this folder (and my site repo/host only if I ask you to publish the widget page).
2. Check which of the two accounts I already have: a free Cloudflare account, and an AI API account (Anthropic, OpenAI, or any OpenAI-compatible provider). For any I don't have, walk me step by step through signing up, one screen at a time, and wait for me to confirm before moving on.
3. Run "npx wrangler login" and pause. I will sign in and approve access in my own browser. Never ask me for my Cloudflare password or API token in chat.
4. Pause and ask me to create a dedicated API key for this widget with a hard monthly spend cap (for example $5/month) and automatic reloads turned off, following "How to get a safe, budget-capped API key" in README.md. Then have me paste it into "npx wrangler secret put API_KEY", or store it as that secret for me. Never ask for my personal or main key, and never put any key in HTML, config.json, knowledge.json, wrangler.toml or source control.
5. In wrangler.toml, set a unique worker name, ALLOWED_ORIGINS to my live site's exact origin(s) (comma-separated, no trailing slash), PROVIDER and MODEL for the provider I chose, and two rate-limiter namespace IDs (PER_IP_LIMITER and SITE_LIMITER) that are unique in my Cloudflare account.
6. Confirm API_KEY is stored as a Cloudflare secret, then deploy the worker with "npx wrangler deploy" and note the worker URL.
7. Update config.json: set "mode": "byok" and "workerUrl" to the live worker URL ending in /ask.
8. Run "node validate.mjs" and fix any errors.
9. Ask me a live test question from my allowed site and confirm I get an AI answer with citations. Then verify the fallback: confirm that when the worker can't answer, the widget shows the static answer from knowledge.json instead of breaking.
10. Tell me what you changed, the live URLs, and anything I still need to do (for example, uploading the widget files to my site host).
```

Prefer to do it yourself? Follow the manual steps right below.

### Option B: Manual setup

1. Ensure root `knowledge.json` is the same version served to the browser. Wrangler bundles it into the worker. Updating the browser file alone does not update the worker: redeploy after knowledge changes.
2. Install Cloudflare Wrangler 4.36+ in your own environment. Set a unique worker name, your exact allowed origins (comma separated, no trailing slashes), and your provider and model in `wrangler.toml` (see the key guide above). The example model is configurable, not a model-availability guarantee.
3. Choose two rate-limit namespace IDs unique in your Cloudflare account. Keep both `PER_IP_LIMITER` and `SITE_LIMITER` configured. The handler refuses model calls if either is absent.
4. Set your key with `wrangler secret put API_KEY`. **Never put it in config.json, HTML, source control or browser code.** For local Wrangler development only, use an ignored `.dev.vars` file.
5. Review the deployment and billing settings, then deploy with `wrangler deploy` in your account. Set config `mode` to `byok` and `workerUrl` to `https://YOUR-WORKER.workers.dev/ask`.
6. Smoke-test from the actual allowed site: good match, no match, provider refusal/outage, rate limit, disallowed origin and citation navigation. Confirm the configured model supports the response schema. This repository's tests mock the provider and bindings; they do not certify a live deployment.

The worker caps question length, request/response size, output tokens and provider timeout. Native rate limits are **approximate per Cloudflare location**, not a strict global budget or daily cap. CORS is a browser boundary, not authentication: a non-browser caller can forge an Origin. IP rotation and multiple locations can evade simple limits. Use provider-side spending controls where available and additional abuse protection for a public commercial deployment; do not claim a hard dollar cap from this implementation.

Privacy: in static mode matching stays in the browser. In BYOK mode, the question and retrieved entries go to the buyer's worker and their chosen AI provider. For OpenAI, `store:false` is set; it is not a promise of zero provider retention. Publish a suitable notice and avoid collecting sensitive questions.

## Reskin with your agent

Copy this prompt:

> Reskin this Q&A widget to match my site. Keep the data contract, accessible form labels, keyboard focus, 44px targets, source links, no-match/contact behavior and mode disclosures. Edit config.json first. CSS variables in widget.css are --qa-bg, --qa-ink, --qa-accent, --qa-radius and --qa-font. accentColor in config controls --qa-accent and, through it, the Ask button, link and eyebrow colors (--qa-button, --qa-on-accent, --qa-link), which keep readable contrast automatically. Do not add dependencies, tracking, external fonts or invented answers. Show me both fixtures at 375px and desktop before publishing.

The widget title is an `h2` by default; set `headingLevel` in `config.json` if your page needs a different level. Layout responds to the widget's own width (container queries), so a narrow sidebar stacks the input and Ask button even on a desktop screen.

Shadow DOM isolates internal styles from host-page selectors. Set inherited variables on `[data-qa-host]` or edit the shipped CSS; test contrast after customizations. The iframe uses its own page styles.

## Verify the engine

```sh
npm test
node validate.mjs fixtures/resume/config.json fixtures/resume/knowledge.json
node validate.mjs fixtures/small-biz-faq/config.json fixtures/small-biz-faq/knowledge.json
```

Optional browser tests require Playwright **only for development** (`npm install --no-save playwright`, then `npx playwright install chromium`). Run `npm run test:browser`. An existing Playwright installation can be supplied as an absolute module path in `QA_PLAYWRIGHT_MODULE`. Set `QA_SCREENSHOTS` to an output directory to retain fixture screenshots.

Tests cover approved-only retrieval, starter questions, no-match, citations, malformed data, unknown/draft exclusion, worker context integrity, bounded provider requests, origin checks, limits, refused/incomplete/invalid provider responses, mobile layout, keyboard use, inert HTML and BYOK outage fallback. These are functional guards, not a full model-safety evaluation or real-host interoperability certification.

## Technical references

- [Knowledge schema](./schemas/knowledge.schema.json) — local contract.
- [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) — response shape; application rules still need validation.
- [Anthropic Messages API](https://docs.anthropic.com/en/api/messages) — used when `PROVIDER = "anthropic"`; the worker asks for JSON and validates it the same way.
- [Cloudflare rate-limit bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) — per-location approximate limits and binding configuration.
