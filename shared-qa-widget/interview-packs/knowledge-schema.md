# knowledge.json / config.json — canonical contract (Cody, PR #32, hno-skills/shared-qa-widget)

This supersedes the earlier draft schema in this folder. Use this one.

## knowledge.json
```json
{
  "schemaVersion": 1,
  "entries": [
    {
      "id": "lowercase-hyphenated-unique",
      "title": "Short human-readable title (citation label)",
      "tags": ["lowercase", "tags"],
      "questions": ["natural phrasing a user might type"],
      "answer": "Owner-approved plain text answer, states its own scope explicitly.",
      "status": "approved | draft | unknown",
      "source": {
        "type": "document | interview | unknown",
        "label": "human-readable provenance",
        "url": "https://... (optional)"
      }
    }
  ]
}
```

Rules (binding, from Cody 8004139019 / 8004272999):
- Only `status: approved` entries with a non-`unknown` `source.type` are retrieved by the widget. `draft`/`unknown` stay in the file but are excluded from answers.
- A disputed or unverified metric -- including anything carrying a TBC/unconfirmed flag from source material -- MUST be `status: draft` or `unknown` until the owner explicitly approves the exact claim text. Medium confidence from the interview alone is not sufficient to mark it `approved`.
- `answer` must state its own scope (e.g. domestic vs. international, which role/date a claim applies to) -- qualified questions will overmatch an unscoped answer (Maria's QA finding, 8004870707 item 1).
- No private interview transcript content goes into the public JSON -- only the final owner-approved answer text.

## config.json
```json
{
  "schemaVersion": 1,
  "title": "string",
  "subtitle": "string",
  "accentColor": "#hex",
  "placeholder": "string",
  "starterQuestions": ["max 4"],
  "contact": {"label": "string", "url": "mailto: or https://"},
  "fallbackText": "string",
  "mode": "static | byok"
}
```
Escalation/contact display lives in `config.contact` + `config.fallbackText`, not a separate `escalation` block.
