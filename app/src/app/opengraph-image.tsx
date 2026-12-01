import { ImageResponse } from "next/og";
import { ogFonts } from "@/server/seo/og-fonts";
import { BrandCard, OG_SIZE } from "@/components/seo/og-card";

export const alt = "TopSpot — rank is what you pay";
export const size = OG_SIZE;
export const contentType = "image/png";

/** Default share image for every page without its own. */
export default async function Image() {
  return new ImageResponse(<BrandCard />, { ...size, fonts: await ogFonts() });
}
