/**
 * `npm run preview`: a production build on your own machine (fast, like the live site) that still uses the
 * payment simulator and dev mailbox. Only honoured when APP_URL is this machine (localhost) or a private
 * home/office network address (so phones on the same Wi-Fi can test it), and only with the embedded
 * database — so it can never switch a deployed site into test mode.
 */
export function isLocalPreview(flag: string | undefined, appUrl: string, databaseUrl: string | undefined): boolean {
  if (flag !== "1") return false;
  if (databaseUrl && !databaseUrl.startsWith("pglite:")) return false;
  try {
    const host = new URL(appUrl).hostname;
    return ["localhost", "127.0.0.1", "[::1]"].includes(host) || isPrivateIPv4(host);
  } catch {
    return false;
  }
}

/** 10.x.x.x, 172.16–31.x.x, 192.168.x.x (RFC 1918). */
export function isPrivateIPv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (m.slice(1).some((p) => Number(p) > 255)) return false;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}
