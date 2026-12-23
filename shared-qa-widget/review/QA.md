# Engine review evidence — 2026-12-23

Node 22.23.2: `npm test` passes 14/14 tests. Both fixture pairs pass `validate.mjs`. `wrangler deploy --dry-run --outdir /tmp/shared-qa-worker-bundle` passes with Wrangler 4.173.1; no deployment performed.

Playwright/Chromium passes: both fixture flows at 375 × 812, starter pills, Enter submission, citation ID/title and source navigation, unknown-question/contact fallback, visible keyboard focus, 44px buttons, reduced-motion preference, inert injected HTML, BYOK outage degrading to a labeled static result, and two simultaneous embeds at 1280px with hostile host button styles. The multi-embed check caught and fixed invisible mounting when the embed script appears in `<head>`; those widgets now mount in the body.

Screenshots inspected:

- [Résumé, 375px](resume-375.png)
- [FAQ, 375px](small-biz-faq-375.png)
- [Both embeds, 1280px](both-desktop.png)

Not verified: live Ghost/Vercel/Cloudflare Pages/GitHub Pages installation; live paid model request; Cloudflare production limiter behavior; assistive-technology screen-reader session; Magnus's interview-pack outputs; final paid zip contents. Provider responses and limit bindings were mocked in functional tests. Model semantic grounding is not established by citation membership tests. Maria owns independent UX acceptance; Gary owns final packaging QA.
