# Engine review evidence — 2026-12-23

Node 22.23.2: `npm test` passes 14/14 tests. Both fixture pairs pass `validate.mjs`. `wrangler deploy --dry-run --outdir /tmp/shared-qa-worker-bundle` passes with Wrangler 4.173.1; no deployment performed.

Playwright/Chromium passes: both fixture flows at 375 × 812, starter pills, Enter submission, citation ID/title and source navigation, unknown-question/contact fallback, visible keyboard focus, 44px buttons, reduced-motion preference, inert injected HTML, BYOK outage degrading to a labeled static result, and two simultaneous embeds at 1280px with hostile host button styles. The multi-embed check caught and fixed invisible mounting when the embed script appears in `<head>`; those widgets now mount in the body.

Screenshots inspected:

- [Résumé, 375px](resume-375.png)
- [FAQ, 375px](small-biz-faq-375.png)
- [Both embeds, 1280px](both-desktop.png)

Not verified: live Ghost/Vercel/Cloudflare Pages/GitHub Pages installation; live paid model request; Cloudflare production limiter behavior; assistive-technology screen-reader session; Magnus's interview-pack outputs; final paid zip contents. Provider responses and limit bindings were mocked in functional tests. Model semantic grounding is not established by citation membership tests. Maria owns independent UX acceptance; Gary owns final packaging QA.

## Maria review fixes — 2026-12-23 (Gary, for Cody)

Fixes for the 8 defects in [Maria's review](https://github.com/highnoonoffice/communication-dashboard/pull/1#issuecomment-8004870707). Node 24.24.0: `npm test` passes 20/20 (14 original + 6 new regression tests). `validate.mjs` passes for root, both fixtures, and Magnus's PR #33 `test-config-resume`/`test-output-resume.knowledge` and `test-config-faq`/`test-output-faq.knowledge`. Browser suite passes in system Chrome via Playwright, including new checks for items 1, 3, 4, 5, 6, 7 and 8. Screenshots regenerated: `resume-375.png`, `small-biz-faq-375.png`, `both-desktop.png`; added `navy-accent-desktop.png` and `answer-in-view-375.png`.
