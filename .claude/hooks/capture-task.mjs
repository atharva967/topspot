#!/usr/bin/env node
// Hook: TaskCompleted — append every task-completion event to a JSONL log.
// Cross-platform (Node) port of claude-agent-teams/hooks/capture-output.sh,
// which needs python3 (not available on this Windows machine).
// Log path: $TEAM_SESSION_LOG (relative to the project dir) or agent-teams/logs/team-session-log.jsonl
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";

let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => (raw += c));
process.stdin.on("end", () => {
  let input = {};
  try { input = raw ? JSON.parse(raw) : {}; } catch { input = { unparsed: raw.slice(0, 2000) }; }

  const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const rel = process.env.TEAM_SESSION_LOG || "agent-teams/logs/team-session-log.jsonl";
  const logFile = isAbsolute(rel) ? rel : join(projectDir, rel);

  const line = {
    timestamp: new Date().toISOString(),
    event: "task_completed",
    teammate: input.teammate_name ?? input.teammate ?? input.agent_name ?? "unknown",
    task: input.task_subject ?? input.task ?? input.task_description ?? "",
    task_id: input.task_id ?? null,
    team: input.team_name ?? null,
    session_id: input.session_id ?? null,
    raw: input, // keep the full payload: hook input fields can change between Claude Code versions
  };

  try {
    mkdirSync(dirname(logFile), { recursive: true });
    appendFileSync(logFile, JSON.stringify(line) + "\n");
  } catch (e) {
    console.error(`capture-task: could not write ${logFile}: ${e.message}`);
  }
  process.exit(0); // never block completion from the logger
});
