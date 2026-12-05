# AI Company HQ

The CEO workspace uses the existing Réseau de Control authentication and a private `company_hq` schema. It includes seven departments, five editable employee profiles, a mission register, and recent activity. Automated and paid execution default to paused.

## Frontend

`index.html` loads `hq.js` and `hq.css`. Routes: `#office`, `#room/<id>` (department, `ceo`, `meeting`), `#room/<id>/mission/<missionId>`, `#team`. Older hashes redirect. When you deploy, bump the version in `version.json`, `APP_VERSION` in `hq.js` and the `?v=` query strings in `index.html` together, so open tabs show the reload banner.

## Run

Serve the repository root with a local static HTTP server. GitHub Pages publishes `main:/ (root)`. The browser uses a Supabase publishable key and holds the signed-in session in memory. Reloading requires signing in again.

Apply the versioned migration to the existing Réseau de Control project. In the Supabase SQL editor, add only the CEO's verified Supabase Auth user UUID to `company_hq.company_members`. The migration intentionally contains no account identifiers. Existing Auth accounts require no changes.

The dashboard calls `public.ai_company_hq`. It validates explicit CEO membership on every request. The private schema has no browser grants. No provider calls, integrations, or background workers are enabled.

## Alex’s provider planning

HQ uses the Gemini key already saved in YouTube Control’s AI Keys settings. The `hq-gemini-relay` function runs in YouTube Control and uses its existing server-only key lookup. Deploy `hq-alex-plan` in Réseau de Control and `hq-gemini-relay` in YouTube Control.

The CEO confirms the selected mission contains only non-sensitive information before sending it to Gemini. Each run consumes one approved attempt. HQ supplies the relay with a single-use reservation bound to the CEO; the relay fetches mission context from HQ and sends one request to Gemini 3.1 Flash-Lite. The key stays in YouTube Control. There is no retry or provider fallback.

To authorize another manual attempt, set `company_hq.settings.alex_paid_runs_remaining` to the authorized count and verify execution is unpaused. Gemini charges follow the existing Google project’s billing settings. Use the rules-based planner for confidential missions. Usage and run status are recorded in `company_hq.alex_plan_runs`.

HQ also supports DeepSeek Flash with thinking disabled. The relay uses YouTube Control’s existing `DEEPSEEK_API_KEY`, with a server-side Vault lookup if the environment secret is absent. Gemini and DeepSeek share the manual HQ allowance. Each request is bound to the selected provider, with no automatic retry or fallback to a different provider.
