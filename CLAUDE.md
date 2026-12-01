# CLAUDE.md — "Bid for a top spot" (TechnoTribes)

A pay-to-rank public leaderboard: makers pay to list their product/handle; rank = money paid (cumulative per board window). Inspired by outbid.lol. **We are in the planning phase — do not scaffold or build the app until the team approves the docs.**

## Read first
- **`prd.md`** — what we build (Global USD board + India INR/UPI board), audience, features F-01…F-43
- **`techspec.md`** — source of truth for code: stack, schema, ranking rules, payment flow, APIs, tests
- **`appflow.md`** — routes, screens, user flows, state machines
- `docs/README.md` — research index
- `docs/01-reverse-engineering.md` — how outbid.lol / puremoney.lol / dotlol.lol work (rules, APIs, stack)
- `docs/02-competitor-landscape.md` — the 230+ clone market
- `docs/03-product-spec.md` — what we build + differentiators (items marked [DECIDE] are open)
- `docs/04-architecture.md` — stack, data model, flows (source of truth for code structure)
- `docs/05-roadmap-and-launch.md` — phases and launch plan

## Planned stack (see docs/04)
Next.js 16 App Router + TypeScript strict · Tailwind v4 + shadcn/ui · Postgres + Drizzle · Upstash Redis · Better Auth (magic link) · Dodo Payments (default; Razorpay/Stripe adapters) · Resend · Vercel. App code will live in `app/`.

## Non-negotiable rules (money code)
- Money is integer minor units + currency; never floats.
- Ranks/amounts are computed server-side only; a payment is real only after a verified, idempotent provider webhook.
- `payments` is append-only; refunds/disputes are status changes with an audit trail.
- Ties: earlier first successful payment ranks higher.
- Outbound listing links: `rel="sponsored noopener"`, query params stripped, `utm_source` added by our redirect.
- Every ranking rule change needs unit tests in `src/server/ranking`.

## Working with Agent Teams
- Agent Teams is enabled for this folder in `.claude/settings.json` (`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`, in-process teammates — Windows has no tmux).
- Ready-made team prompts: `agent-teams/prompts/`. Reference guide (cloned repo): `claude-agent-teams/`.
- **File ownership is mandatory** when several teammates write code — each prompt lists owned paths; never edit another teammate's paths, message them instead.
- `TaskCompleted` hooks: every completion is logged to `agent-teams/logs/team-session-log.jsonl`; once `app/package.json` exists, `typecheck`, `lint` and `test` must pass before a task can be marked complete.
- Default teammate model: Sonnet for implementation; Opus for architecture/review/judgment; Haiku for bulk mechanical work.

## Conventions (for when we build)
- Domain logic in `app/src/server/**` (no React); UI in `app/src/components/**`; routes in `app/src/app/**`.
- Zod schemas shared between server actions and forms.
- Tests: Vitest for `src/server`, Playwright for the claim → pay → rank → alert path.
- Keep all downloads and installs inside this project folder.
