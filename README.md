# AI Company HQ

The CEO workspace uses the existing Réseau de Control authentication and a private `company_hq` schema. It includes seven departments, five editable employee profiles, a mission register, and recent activity. Automated and paid execution default to paused.

## Run

Serve the repository root with a local static HTTP server. GitHub Pages publishes `main:/ (root)`. The browser uses a Supabase publishable key and holds the signed-in session in memory. Reloading requires signing in again.

Apply the versioned migration to the existing Réseau de Control project. In the Supabase SQL editor, add only the CEO's verified Supabase Auth user UUID to `company_hq.company_members`. The migration intentionally contains no account identifiers. Existing Auth accounts require no changes.

The dashboard calls `public.ai_company_hq`. It validates explicit CEO membership on every request. The private schema has no browser grants. No provider calls, integrations, or background workers are enabled.

## Alex’s provider-backed planning

The rules-based planner is available without a provider. The separate OpenAI action sends the selected mission, Alex’s saved instructions, and the unpaused employee roster to the provider after CEO confirmation. The model drafts a plan for review and has no dispatch, publishing, or production tools.

Deploy the `hq-alex-plan` Edge Function and set `HQ_OPENAI_API_KEY` in Supabase Edge Function secrets. After the CEO authorizes an allowance, an operator can set `company_hq.settings.alex_paid_runs_remaining` to that number and explicitly lift `execution_paused`. To stop new paid runs, set `execution_paused` to true. Each reservation consumes an approved run, including failures or timeouts. The function makes at most one provider request per reservation, with a 12,000-byte request limit and a 1,500-token completion limit. Review the model’s published rates before approving new runs. Keep the allowance at zero while onboarding.

Provider run status and reported token usage are stored in `company_hq.alex_plan_runs`. Provider errors leave the existing plan available.
