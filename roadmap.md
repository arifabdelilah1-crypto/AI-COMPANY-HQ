# AI Company HQ roadmap

Last updated December 5, 2026.

## Milestone log

| Milestone | Status | Main work and evidence |
| --- | --- | --- |
| HQ foundation | Complete | Created the private `company_hq` schema in the existing Réseau de Control Supabase project. Added an authenticated API with an explicit CEO allowlist and seeded seven departments and five employee profiles. Database tests covered rejected non-member access, mission creation and closure, and employee edits. |
| CEO dashboard | Complete | Built the overview, mission register, employee editor, portfolio, and activity log. Deployed on GitHub Pages and fixed the publishing root so the dashboard loads at the main URL. The CEO confirmed successful sign-in. |
| Alex’s first playbook | Complete | Saved mission-planning and delegation instructions on Alex’s profile. They cover measurable outcomes, assignments, dependencies, acceptance criteria, evidence, and CEO approvals. Added a practice scenario about identifying three recipe pages to refresh. |
| Alex’s rules-based planning draft | Complete | Added **Generate plan** to open missions. HQ saves a structured draft for CEO review and names the evidence needed for the recipe refresh scenario. |
| Alex’s provider-backed planning | Complete | Ran the recipe refresh mission from the HQ browser using YouTube Control’s existing Gemini key. The Gemini draft saved three assignments and recorded 531 input tokens and 281 output tokens. The one-run allowance was consumed. |
| Employee assignments and quality review | Planned | Turn accepted plans into durable assignments. Teach Emma to evaluate SEO opportunities using dated source data and Daniel to verify evidence and acceptance criteria. Add approval and activity records. |
| Read-only business integrations | Planned | Start with Search Console through Réseau de Control. Verify the data contract and account permissions before connecting YouTube Control, KDP, or other business systems. |
| Controlled operations | Planned | Add execution limits, cost tracking, emergency stop enforcement, and approval gates. Validate manually triggered runs before enabling schedules or external write actions. |

| Dashboard usability | Complete | Added mission search and filters, visible Gemini allowance, an in-dashboard confirmation dialog, and clearer progress and error feedback. |

| DeepSeek planning option | Complete | Added DeepSeek Flash beside Gemini, reusing YouTube Control’s server-side key path and the one-use authorization. Live DeepSeek billing remains untested. |

| Read-only Search Console evidence | Complete | Added a dated 28-day report to recipe missions, with a ranked review shortlist, source metrics, and per-site coverage. It reuses existing synced data and makes no model or WordPress calls. |

| Recipe refresh proposal review | Complete | Reviewed the three candidate pages and added independently reviewable drafts in HQ. Decisions are recorded without WordPress publishing. |

| Guided HQ home and review queue | Complete | Added a clear starting page, one-click access to draft review, a pending count, and focused pages for missions, employees and the portfolio. |

| Agency office floor | Complete | Added eight interactive offices, department contacts and mission counts, plus a meeting-room shortcut to reviews. |

| Office rebuild (v2026-12-05.1) | Complete | Rebuilt the frontend (`index.html`, `hq.js`, `hq.css`) around the office: a "Waiting for you" next action, a clickable floor plan with per-room badges, room pages (team, needs-you, missions, Search Console evidence, mission form fixed to that department), Alex’s office (new mission + status pipeline + activity), and a meeting-room approval desk showing what changes, why, the evidence, and what approval does. Mission states come only from backend data: Waiting for a plan, Plan ready for review, Complete, Cancelled. Old hash links (`#overview`, `#review`, `#missions`, `#employees`, `#portfolio`) redirect to the new rooms; `version.json` shows a reload banner in stale tabs; the old `app.js` now points cached pages to the current office. Phone layout uses a bottom bar. No backend or migration changes. Verified with a mocked-API browser test: legacy deep link through sign-in, room navigation, mission creation in the correct department, draft approval making only the `hq_recipe_proposals` call (no WordPress or model call), keyboard-only room entry, and phone layout. |

- December 6, 2026. Added CEO decisions for exact mission plan revisions, with a review queue and approval history. Approved assignments remain available for manual follow-up.

- December 6, 2026. Added CEO-managed Gemini/DeepSeek allowances and YouTube Studio channel readiness with individually authorized production and next-slot scheduling for eligible channels. Trained Alex, Adam, and Daniel on the pilot workflow.

- December 6, 2026. Added per-channel YouTube idea approval. Approved ideas enter production with a saved audit record, render and quality status, and automatic YouTube-only scheduling on eligible channels.

- December 7, 2026. Trained Emma (on-page and monitoring), Nora (off-page), and Lina (titles and metadata). Each has an initial recipe mission with Daniel assigned to verify evidence.

- December 7, 2026. Connected the Recipe studio to read-only Réseau de Control reports for Search Console trends, GA4 referrals and indexing coverage.

## Next milestone — choose the first publishing test

1. Review the three proposals inside the recipe refresh mission and record the CEO’s decisions.
2. Confirm the exact fields and scope of the first WordPress edit before publishing.
3. Record the previous values and compare Search Console performance after the change has had time to settle.

**Done when** the CEO can reproduce the ranking from linked records and authorize individual refreshes.

## How to maintain this file

Update the same milestone row when its status changes. Record the main change and how it was verified. Add new rows when scope expands, and keep the next milestone explicit.
