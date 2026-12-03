# AI inquiry triage and draft replies (reference)

Tag: `reference`. Built 2026-12-02 (full-draft mode, Cameron approved `fetch`). **[extra, not from class]:** calling a model API with plain `fetch` (class covered calling an external API from Node and Secrets Manager; no new library). Column-level `GRANT UPDATE` on `ai_triage` is also extra.

## What it does
An editor or admin opens `/admin/inquiries/:id` and presses **Suggest triage and draft reply**. The server asks the model for a type, focus area ("pillar"), likely value (low/medium/high), a spam flag and a short first reply. The result is saved as a **suggestion** (`ai_triage`) and a **draft** email (`email_message`, status `draft`). Staff review it, record their own decision (this logs overrides for Q13 accuracy), edit the draft and send it with the existing reply form. Nothing is sent or assigned automatically. Suggested owner = default owner of the type the AI picked (a plain rule; no staff names go to the model).

## Service, data, cost, outage (brief requirement)
- **Service:** Google AI Studio / Gemini API `generateContent` (Cameron's choice 2026-12-02), default model `gemini-3.5-flash-lite` (env `AI_MODEL`; model names change often, check the current list), key in `LLM_API_KEY` (Secrets Manager on AWS) sent in the `x-goog-api-key` header. `AI_PROVIDER=anthropic` switches to the Anthropic Messages API (`claude-haiku-5-5`). Endpoint is env-overridable (`AI_API_URL`).
- **Data terms (verified in Google's Gemini API Additional Terms, 2026-12-02):** on the *unpaid* tier (free quota, AI Studio) Google uses submitted content and responses to improve its products, human reviewers may read it, and the terms say not to submit sensitive, confidential or personal information. Activating a Cloud Billing account makes all use a Paid Service. **Decision (Cameron, 2026-12-02): free-tier key for the demo; a billed key (Cloud Billing on, with a low budget alert) is required for a full launch with real donor inquiries.** While on the free key, press the AI button only on seed/test inquiries (a staff click is the only thing that sends text to Google, but any stranger can submit the public form), and say so in the AI documentation and pitch.
- **Data sent:** the inquiry message text (emails and phone numbers removed, cut to 2,000 characters), the inquiry type label the sender chose, focus areas they ticked, whether they are an organization, the giving range, and the list of allowed types/focus areas. **Never sent:** sender name, email, phone, account, field entries, photos, beneficiary data. A name typed inside the message text cannot be reliably removed.
- **Cost:** $0 on the free tier for the demo; for launch, a billed key (cost line = Q14 tokens x current price list, not yet measured) [unverified]. Bounded by a hard cap of `AI_DAILY_CAP` (default 40) model calls per rolling 24 hours, counted from `ai_run`; set a spend limit at the provider as the real backstop. Use Q14 (tokens by month) x the current price list for the cost line.
- **Outage / off:** off unless `AI_STUB=false` and a key is set (`AI_STUB` unset follows `USE_STUBS`). Timeout (`AI_TIMEOUT_MS`, default 15 s), HTTP error, unreadable or invalid answer, and the daily cap all show "AI unavailable" and change nothing; staff work by hand exactly as before.

## Safety design
- Only a signed-in editor/admin can trigger a call (CSRF, role check, test accounts refused), so bots on the public form cannot spend money.
- The message is untrusted: sent inside `<inquiry>` tags, the prompt says it is data, no tools are given, the answer must be one JSON object, every id is checked against the real tables, the draft is dropped if it contains a link or is the wrong size, and drafts are rendered escaped.
- One suggestion per inquiry (primary key); the app role can INSERT `ai_run`/`ai_triage` and UPDATE only the review columns, never `predicted_*`, never DELETE.

## Turning it on (group, AWS)
1. Re-run `db/app-role.sql` as the RDS admin (new grants: INSERT on `ai_run`, `ai_triage`; UPDATE on the `final_*`/review columns of `ai_triage`; USAGE on `ai_run_ai_run_id_seq`).
2. Secrets Manager: store the Gemini API key as clean plaintext (no newline), add the IAM statement like the Resend one, add Beanstalk property `LLM_API_KEY` (secret ARN).
3. Beanstalk properties: `AI_STUB=false` (leave `USE_STUBS=true`; flipping it needs `MFA_ENC_KEY`), optional `AI_PROVIDER` (default `gemini`), `AI_MODEL`, `AI_DAILY_CAP`. Set a provider-side budget/limit.
4. Deploy a build that includes these files; test one inquiry; check `ai_run` has an `ok` row.

## Tested (2026-12-02, local PG, fake model server, real app)
`docs/ai-triage-test.js`: 89/89 checks with the Gemini request/response shape (`TEST_PROVIDER=gemini`, default) and 82/82 with Anthropic (`TEST_PROVIDER=anthropic`) (roles/CSRF, happy path and stored rows, privacy of the request, redaction, injection-shaped input, malformed/unknown/over-long answers, link and markup in drafts, HTTP 401/500, non-JSON, timeout, daily cap, switched off, no key, closed inquiry, override logging and Q13, existing reply flow, least-privilege grants). Needs `npm i embedded-postgres pg` in a scratch folder; not part of the repo build.
**Not tested:** the real Gemini or Anthropic API (no key was available). The Gemini shape (endpoint `/v1beta/models/{model}:generateContent`, `x-goog-api-key`, `systemInstruction`, `generationConfig.responseMimeType/maxOutputTokens`, `candidates[].content.parts[].text`, `usageMetadata`) was read from Google's docs; `thinkingConfig` is deliberately not sent. First live call is the real test.

## Still to do (brief)
- 30-inquiry accuracy test and report (the seed has about 30 inquiries with a stored type/focus area to compare against; the labels came from the same authors, say so). Real inquiries and spam/injection samples labeled by a teammate are better.
- AI disclosure statement (Cameron's own words; review mode).
- Optional: auto-run after the form saves (`AI_AUTO`), not built; donor-update drafts, not built.
