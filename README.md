# AI Company HQ

The CEO workspace uses the existing Réseau de Control authentication and a private `company_hq` schema. It includes seven departments, five editable employee profiles, a mission register, and recent activity. Automated and paid execution default to paused.

## Run

Serve the repository root with a local static HTTP server. GitHub Pages publishes `main:/ (root)`. The browser uses a Supabase publishable key and holds the signed-in session in memory. Reloading requires signing in again.

Apply the versioned migration to the existing Réseau de Control project. In the Supabase SQL editor, add only the CEO's verified Supabase Auth user UUID to `company_hq.company_members`. The migration intentionally contains no account identifiers. Existing Auth accounts require no changes.

The dashboard calls `public.ai_company_hq`. It validates explicit CEO membership on every request. The private schema has no browser grants. No provider calls, integrations, or background workers are enabled.
