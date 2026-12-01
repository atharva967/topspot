import { describe, expect, it } from "vitest";
import { REGIONS } from "@/server/config/regions";
import { formatMinor, formatUnits, MoneyError, minorToUnits, unitsToMinor } from "@/server/money";

describe("money", () => {
  it("converts units ↔ minor", () => {
    expect(unitsToMinor(199, REGIONS.in)).toBe(19_900);
    expect(minorToUnits(19_900, REGIONS.in)).toBe(199);
  });
  it("refuses fractions and unsafe numbers", () => {
    expect(() => unitsToMinor(1.5, REGIONS.global)).toThrow(MoneyError);
    expect(() => minorToUnits(150, REGIONS.global)).toThrow(MoneyError);
    expect(() => unitsToMinor(Number.MAX_SAFE_INTEGER, REGIONS.global)).toThrow(MoneyError);
  });
  it("formats INR with Indian grouping and USD normally", () => {
    expect(formatUnits(125_000, REGIONS.in)).toBe("₹1,25,000");
    expect(formatUnits(17_006, REGIONS.global)).toBe("$17,006");
    expect(formatMinor(259_900, REGIONS.in)).toBe("₹2,599");
  });
  it("compact INR uses lakh / crore", () => {
    expect(formatUnits(420_000, REGIONS.in, { compact: true })).toBe("₹4.2L");
    expect(formatUnits(35_000_000, REGIONS.in, { compact: true })).toBe("₹3.5Cr");
    expect(formatUnits(2_600, REGIONS.in, { compact: true })).toBe("₹2.6K");
    expect(formatUnits(269_556, REGIONS.global, { compact: true })).toBe("$269.6K");
  });
});
