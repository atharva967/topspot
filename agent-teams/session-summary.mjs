#!/usr/bin/env node
// Summarize an Agent Teams session log (written by .claude/hooks/capture-task.mjs).
// Node port of claude-agent-teams/hooks/session-summary.sh (that one needs python3).
// Usage: node agent-teams/session-summary.mjs [path/to/log.jsonl]
// Output: agent-teams/logs/TEAM_SESSION_SUMMARY.md
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";

const log = process.argv[2] || "agent-teams/logs/team-session-log.jsonl";
if (!existsSync(log)) {
  console.error(`No session log at ${log}. It is created automatically when a teammate completes a task.`);
  process.exit(1);
}
const events = readFileSync(log, "utf8").split("\n").filter(Boolean).flatMap((l) => {
  try { return [JSON.parse(l)]; } catch { return []; }
});
if (!events.length) { console.error("Log is empty."); process.exit(1); }

const count = (key) => events.reduce((m, e) => ((m[e[key] ?? "unknown"] = (m[e[key] ?? "unknown"] || 0) + 1), m), {});
const byMate = Object.entries(count("teammate")).sort((a, b) => b[1] - a[1]);
const ts = events.map((e) => e.timestamp).sort();
const esc = (s) => String(s ?? "").replace(/\|/g, "\\|").slice(0, 80);

const out = [
  "# Team Session Summary", "",
  `**Window:** ${ts[0]} → ${ts.at(-1)}  `,
  `**Tasks completed:** ${events.length}  `,
  `**Teammates:** ${byMate.length}`, "",
  "## By teammate", "", "| Teammate | Tasks |", "|---|---|",
  ...byMate.map(([n, c]) => `| ${esc(n)} | ${c} |`), "",
  "## Timeline", "", "| Time | Teammate | Task |", "|---|---|---|",
  ...events.map((e) => `| ${e.timestamp} | ${esc(e.teammate)} | ${esc(e.task)} |`), "",
];
const dest = join(dirname(log), "TEAM_SESSION_SUMMARY.md");
writeFileSync(dest, out.join("\n"));
console.log(`Wrote ${dest} (${events.length} tasks, ${byMate.length} teammates)`);
