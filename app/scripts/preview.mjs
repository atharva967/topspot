// `npm run preview` — build + run the production version on this machine (fast like the live site),
// still using the payment simulator and the dev mailbox. Phones/tablets on the same Wi-Fi can open it too.
// Options: `npm run preview -- --port 3001 --no-build --localhost-only`.
// Stop `npm run dev` first: the local database can only be open in one program at a time.
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";

const args = process.argv.slice(2);
const portIdx = args.indexOf("--port");
const port = portIdx >= 0 ? args[portIdx + 1] : "3000";
const skipBuild = args.includes("--no-build");

/** This PC's address on the home/office network (what a phone on the same Wi-Fi uses). */
function lanAddress() {
  const candidates = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address));
  return candidates.find((i) => i.address.startsWith("192.168."))?.address ?? candidates[0]?.address ?? null;
}

const lan = args.includes("--localhost-only") ? null : lanAddress();
// Links in emails and the simulated checkout use APP_URL, so it must be an address the phone can reach.
const appUrl = process.env.APP_URL || `http://${lan ?? "localhost"}:${port}`;

const env = { ...process.env, NODE_ENV: "production", TOPSPOT_LOCAL_PREVIEW: "1", APP_URL: appUrl };

function run(cmd, cmdArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, cmdArgs, { stdio: "inherit", shell: true, env });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${cmdArgs.join(" ")} exited with ${code}`))));
  });
}

try {
  if (!skipBuild) {
    console.log("\n▶ Building the production version (about 1 minute)…\n");
    await run("npx", ["next", "build"]);
  }
  console.log(`\n▶ TopSpot preview is starting:`);
  console.log(`   On this computer:            http://localhost:${port}`);
  if (lan) console.log(`   On a phone/tablet (same Wi-Fi): http://${lan}:${port}`);
  console.log(`   Links in emails/checkout use:   ${appUrl}`);
  console.log(`   Stop with Ctrl + C\n`);
  await run("npx", ["next", "start", "-p", port, "-H", "0.0.0.0"]);
} catch (err) {
  console.error(`\n✖ ${err.message}`);
  process.exit(1);
}
