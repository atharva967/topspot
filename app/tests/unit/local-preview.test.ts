import { describe, expect, it } from "vitest";
import { isLocalPreview } from "@/server/local-preview";

describe("local production preview switch", () => {
  it("only turns on for localhost with the embedded database", () => {
    expect(isLocalPreview("1", "http://localhost:3000", undefined)).toBe(true);
    expect(isLocalPreview("1", "http://127.0.0.1:3100", "pglite:../.data/pglite-perf")).toBe(true);
    // Phones on the same Wi-Fi reach the PC by its private network address.
    expect(isLocalPreview("1", "http://192.168.1.23:3000", undefined)).toBe(true);
    expect(isLocalPreview("1", "http://10.209.168.243:3000", undefined)).toBe(true);
    expect(isLocalPreview("1", "http://172.20.0.5:3000", undefined)).toBe(true);
  });
  it("public IPs are not local", () => {
    for (const ip of ["8.8.8.8", "172.32.0.1", "192.169.0.1", "11.0.0.1", "999.1.1.1"]) expect(isLocalPreview("1", `http://${ip}:3000`, undefined), ip).toBe(false);
  });
  it("can never switch a deployed site into test mode", () => {
    expect(isLocalPreview(undefined, "http://localhost:3000", undefined)).toBe(false);
    expect(isLocalPreview("true", "http://localhost:3000", undefined)).toBe(false);
    expect(isLocalPreview("1", "https://topspot.example", undefined)).toBe(false);
    expect(isLocalPreview("1", "https://localhost.evil.com", undefined)).toBe(false);
    expect(isLocalPreview("1", "http://localhost:3000", "postgres://user:pw@neon.tech/db")).toBe(false);
    expect(isLocalPreview("1", "not a url", undefined)).toBe(false);
  });
});
