# AI Company HQ roadmap

Last updated December 3, 2026.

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

## Next milestone — give Emma read-only Search Console evidence

1. Verify the existing Réseau de Control read-only Search Console data contract and estimate its freshness.
2. Provide the recipe refresh mission with a dated 28-day report containing page URLs, impressions, clicks, and CTR.
3. Review Emma’s three ranked candidates and Daniel’s evidence checks before authorizing any WordPress changes.

**Done when** the CEO can reproduce the ranking from linked records and authorize individual refreshes.

## How to maintain this file

Update the same milestone row when its status changes. Record the main change and how it was verified. Add new rows when scope expands, and keep the next milestone explicit.
