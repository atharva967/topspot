#!/usr/bin/env node
// Hook: TaskCompleted — quality gate.
// Port of claude-agent-teams/hooks/task-completed.sh for Windows/Node.
// Exit 2 = block the task from being marked complete and send the output back as feedback.
// Exit 0 = allow.
//
// Behaviour:
//  - No app yet (no app/package.json or package.json at root) -> allow (research/docs phase).
//  - Otherwise runs, in order, whichever of these npm scripts exist: typecheck, lint, test.
//  - Set AGENT_TEAMS_SKIP_GATE=1 to bypass temporarily.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

process.stdin.resume();
process.stdin.on("data", () => {});
process.stdin.on("end", run);

function run() {
  if (process.env.AGENT_TEAMS_SKIP_GATE === "1") process.exit(0);

  const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const candidates = [join(root, "app"), root];
  const appDir = candidates.find((d) => existsSync(join(d, "package.json")));
  if (!appDir) process.exit(0);

  let scripts = {};
  try { scripts = JSON.parse(readFileSync(join(appDir, "package.json"), "utf8")).scripts || {}; } catch {}

  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  for (const name of ["typecheck", "lint", "test"]) {
    if (!scripts[name]) continue;
    const r = spawnSync(npm, ["run", "--silent", name], { cwd: appDir, encoding: "utf8", shell: process.platform === "win32" });
    if (r.status !== 0) {
      const out = `${r.stdout || ""}\n${r.stderr || ""}`.trim().split("\n").slice(-40).join("\n");
      console.error(`Quality gate failed on "npm run ${name}" in ${appDir}. Fix it before marking this task complete.\n${out}`);
      process.exit(2);
    }
  }
  process.exit(0);
}
