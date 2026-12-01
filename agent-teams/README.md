# Agent Teams setup (TechnoTribes)

Built on [cobusgreyling/claude-agent-teams](https://github.com/cobusgreyling/claude-agent-teams), cloned (unchanged) into `../claude-agent-teams/` as the reference guide (patterns, anti-patterns, model selection, troubleshooting, cost calculator).

## What is set up in this folder

| Path | What it does |
|---|---|
| `.claude/settings.json` | Turns on Agent Teams for this project only (`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`), `teammateMode: in-process` (Windows — tmux split panes aren't available), read-only tools pre-allowed, and the two hooks below |
| `.claude/hooks/capture-task.mjs` | `TaskCompleted` → appends every completed task to `agent-teams/logs/team-session-log.jsonl` |
| `.claude/hooks/task-gate.mjs` | `TaskCompleted` → once `app/package.json` exists, runs `typecheck`, `lint`, `test` and **blocks** completion (exit 2) if any fail. Does nothing during the docs phase. Bypass once with `AGENT_TEAMS_SKIP_GATE=1` |
| `agent-teams/prompts/` | Ready-to-paste team prompts for this project: MVP build, review, research, debug |
| `agent-teams/session-summary.mjs` | Turns the log into `agent-teams/logs/TEAM_SESSION_SUMMARY.md` |
| `agent-teams/bootstrap.ps1` | Copies this setup into any other project folder |
| `CLAUDE.md` (project root) | Context every teammate loads automatically |

The original repo's bash hooks need `python3`, which isn't on this machine, so they were ported to Node (`.mjs`) — same behaviour, works on Windows/macOS/Linux. The repo's `teammate-idle.sh` hook was **not** enabled: it counts pending tasks across *all* teams in `~/.claude/tasks` and can keep teammates looping.

## Using it here
1. Restart Claude Code in `F:\bit for a top spot (technotribes)` so it picks up `.claude/settings.json` (the env var is read at startup).
2. Open a prompt from `agent-teams/prompts/`, fill in the `[...]` values, paste it.
3. In-process mode: `Shift+Down` cycles through teammates; type to talk to the selected one.
4. After a session:
   ```powershell
   node agent-teams/session-summary.mjs
   ```

## Using it in a future project
```powershell
powershell -ExecutionPolicy Bypass -File ".\agent-teams\bootstrap.ps1" -Target "F:\path\to\next-project"
```
Then add a `CLAUDE.md` for that project (templates: `claude-agent-teams/claude-md-examples/`).

## Rules of thumb (from the guide)
- 3–5 teammates, 5–6 tasks each. More = coordination overhead + linear token cost.
- **Strict file ownership** per teammate; message the owner instead of editing their files.
- Require **plan approval** for anything touching money, auth or the schema.
- Model choice: judgment → Opus, implementation → Sonnet, bulk/mechanical → Haiku (`claude-agent-teams/model-selection-guide.md`).
- Estimate cost first: `python claude-agent-teams/cost-calculator.py --preset review` (use `python`, not `python3`, on this machine).
- Limits: no `/resume` for teammates, one team per session, no nested teams.

> Agent Teams is an **experimental** Claude Code feature; the flag name and hook fields may change between versions. The hooks log the full raw hook payload so nothing is lost if field names change.
