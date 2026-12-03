# AI Company HQ

The CEO workspace uses the existing Réseau de Control authentication and a private `company_hq` schema. It includes seven departments, five editable employee profiles, a mission register, and recent activity. Automated and paid execution default to paused.

## Run

Serve the repository root with a local static HTTP server. GitHub Pages publishes `main:/ (root)`. The browser uses a Supabase publishable key and holds the signed-in session in memory. Reloading requires signing in again.

Apply the versioned migration to the existing Réseau de Control project. In the Supabase SQL editor, add only the CEO's verified Supabase Auth user UUID to `company_hq.company_members`. The migration intentionally contains no account identifiers. Existing Auth accounts require no changes.

The dashboard calls `public.ai_company_hq`. It validates explicit CEO membership on every request. The private schema has no browser grants. No provider calls, integrations, or background workers are enabled.

## Alex’s Gemini planning

Use the rules-based planner for confidential missions. The Gemini action sends the mission, Alex’s instructions, and employee names and roles after the CEO confirms they contain only non-sensitive information. Review [Google’s terms for unpaid services](https://ai.google.dev/gemini-api/terms).

Confirm the Google AI Studio project is on the Free Tier with billing disabled. Set `HQ_GEMINI_API_KEY` and `HQ_GEMINI_FREE_TIER_CONFIRMED=true` in the HQ Supabase project’s Edge Function secrets. The confirmation flag is an operator attestation and does not query Cloud Billing. Remove the flag before enabling billing. For an existing Google AI Studio Prepay project, verify that Auto-reload is off and its balance covers the run. Store its key as `HQ_GEMINI_PREPAID_API_KEY` instead. Adding that secret is the operator’s confirmation of the billing setup. HQ prefers a configured Free Tier key, sends text to Gemini 3.1 Flash-Lite, and never retries on another key or provider.

To enable one manual test, set `company_hq.settings.alex_paid_runs_remaining` to 1 and unpause execution. This existing counter now limits Gemini attempts, and each reservation consumes one slot. Keep the allowance at zero until the Prepay key is in place and the CEO has approved one attempt. The run status and reported tokens are stored in `company_hq.alex_plan_runs`.
