/**
 * Fonts for share images (next/og can't read woff2). Inter (OFL, assets/fonts/Inter-LICENSE.txt) is
 * vendored so image rendering never needs the network. latin-ext carries the ₹ sign.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

type Weight = 400 | 700 | 800;
type OgFont = {
  name: string;
  data: ArrayBuffer;
  weight: Weight;
  style: "normal";
};

let cached: Promise<OgFont[]> | undefined;

export function ogFonts(): Promise<OgFont[]> {
  cached ??= Promise.all(
    (["latin", "latin-ext"] as const).flatMap((subset) =>
      ([400, 700, 800] as const).map(async (weight) => {
        const buf = await readFile(
          join(
            process.cwd(),
            "assets",
            "fonts",
            `inter-${subset}-${weight}-normal.woff`,
          ),
        );
        return {
          name: subset === "latin" ? "Inter" : "Inter Ext",
          data: buf.buffer.slice(
            buf.byteOffset,
            buf.byteOffset + buf.byteLength,
          ) as ArrayBuffer,
          weight,
          style: "normal" as const,
        };
      }),
    ),
  ).catch((err) => {
    cached = undefined; // retry next time; the image still renders with the built-in font
    console.error("[og] fonts failed to load", err);
    return [];
  });
  return cached;
}
