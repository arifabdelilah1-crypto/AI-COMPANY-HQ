# AI Company HQ roadmap

Last updated December 3, 2026.

## Milestone log

| Milestone | Status | Main work and evidence |
| --- | --- | --- |
| HQ foundation | Complete | Created the private `company_hq` schema in the existing Réseau de Control Supabase project. Added an authenticated API with an explicit CEO allowlist and seeded seven departments and five employee profiles. Database tests covered rejected non-member access, mission creation and closure, and employee edits. |
| CEO dashboard | Complete | Built the overview, mission register, employee editor, portfolio, and activity log. Deployed on GitHub Pages and fixed the publishing root so the dashboard loads at the main URL. The CEO confirmed successful sign-in. |
| Alex’s first playbook | Complete | Saved mission-planning and delegation instructions on Alex’s profile. They cover measurable outcomes, assignments, dependencies, acceptance criteria, evidence, and CEO approvals. Added a practice scenario about identifying three recipe pages to refresh. |
| Alex’s rules-based planning draft | Complete | Added **Generate plan** to open missions. HQ saves a structured draft for CEO review and names the evidence needed for the recipe refresh scenario. |
| Alex’s provider-backed planning | Implemented; live call pending | Switched to Gemini Flash-Lite with no paid fallback. Kept CEO-only requests, plan saving, and usage records. Live execution is pending an existing Google AI Studio Prepay key with Auto-reload off, or a verified unbilled project. |
| Employee assignments and quality review | Planned | Turn accepted plans into durable assignments. Teach Emma to evaluate SEO opportunities using dated source data and Daniel to verify evidence and acceptance criteria. Add approval and activity records. |
| Read-only business integrations | Planned | Start with Search Console through Réseau de Control. Verify the data contract and account permissions before connecting YouTube Control, KDP, or other business systems. |
| Controlled operations | Planned | Add execution limits, cost tracking, emergency stop enforcement, and approval gates. Validate manually triggered runs before enabling schedules or external write actions. |

## Next milestone — verify one approved provider-backed run

1. Configure the existing Gemini Prepay key server-side after checking that Auto-reload is off. Enable one non-sensitive test run against the existing credit balance.
2. Run the planner once and verify that the saved output, proposed assignments, missing evidence, and token usage are visible in the appropriate records.
3. Verify the flow using the recipe refresh mission. The output should show Emma’s analysis assignment, Daniel’s review assignment, and the Search Console data each needs. Until that data is available, the plan should mark the ranking as blocked.

**Done when** the CEO can open the saved plan from a mission, inspect who would do what, and see what is blocked or needs approval. This milestone ends at plan review. Publishing and other external actions belong to subsequent milestones.

## How to maintain this file

Update the same milestone row when its status changes. Record the main change and how it was verified. Add new rows when scope expands, and keep the next milestone explicit.
