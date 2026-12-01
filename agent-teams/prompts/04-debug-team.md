# Prompt — Competing-hypotheses debug team

Based on `claude-agent-teams/examples/competing-hypotheses.md`.

```
Bug: [describe symptom, e.g. "a successful UPI payment did not move the listing up the Today board"].
Spawn 4 teammates (Sonnet) to investigate different hypotheses — e.g. webhook not received/failed
signature, idempotency table swallowed a retry, Redis rank cache out of sync with Postgres,
timezone/window boundary bug. Each must try to disprove the others' theories with evidence
(logs, webhook_events rows, reproductions). Read-only until the lead approves a fix plan.
Write the surviving root cause + fix plan to docs/incidents/<date>-<slug>.md.
```
