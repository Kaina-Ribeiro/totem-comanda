import { describe, expect, it } from "vitest";

import { FEATURES, isServed, unservedFeatures } from "./served";

describe("isServed (COM-177)", () => {
  it("serves every feature when CORE_UNSERVED is not set", () => {
    for (const feature of FEATURES) expect(isServed(feature, {})).toBe(true);
  });

  it("serves every feature when CORE_UNSERVED is empty", () => {
    for (const feature of FEATURES) expect(isServed(feature, { CORE_UNSERVED: "  " })).toBe(true);
  });

  it("hides only the features CORE_UNSERVED names", () => {
    const env = { CORE_UNSERVED: "pace,close-day" };
    expect(isServed("pace", env)).toBe(false);
    expect(isServed("close-day", env)).toBe(false);
    expect(isServed("force-menu", env)).toBe(true);
    expect(isServed("cancel-order", env)).toBe(true);
  });

  it("accepts spaces and line breaks between the names", () => {
    const env = { CORE_UNSERVED: " pace, force-menu\ncancel-order " };
    expect(unservedFeatures(env)).toEqual(["pace", "force-menu", "cancel-order"]);
  });

  it("ignores a name it does not know", () => {
    const env = { CORE_UNSERVED: "coupons,pace" };
    expect(unservedFeatures(env)).toEqual(["pace"]);
  });
});

describe("isServed: tables (COM-181)", () => {
  it("hides the tables page when CORE_UNSERVED names it", () => {
    expect(isServed("tables", { CORE_UNSERVED: "pace,tables" })).toBe(false);
  });

  it("serves the tables page when CORE_UNSERVED is not set", () => {
    expect(isServed("tables", {})).toBe(true);
  });
});

describe("isServed: take-out (contract 2.3.0)", () => {
  it("knows the take-out name", () => {
    expect(FEATURES).toContain("take-out");
  });

  it("hides take-out when CORE_UNSERVED names it", () => {
    expect(unservedFeatures({ CORE_UNSERVED: "tables,take-out" })).toEqual(["tables", "take-out"]);
    expect(isServed("take-out", { CORE_UNSERVED: "take-out" })).toBe(false);
  });

  it("serves take-out when CORE_UNSERVED is not set", () => {
    expect(isServed("take-out", {})).toBe(true);
  });
});

describe("isServed: environments (contract 2.6.0)", () => {
  it("hides the environments when CORE_UNSERVED names them", () => {
    expect(unservedFeatures({ CORE_UNSERVED: "tables,environments" })).toEqual(["tables", "environments"]);
    expect(isServed("environments", { CORE_UNSERVED: "environments" })).toBe(false);
  });

  it("serves them when CORE_UNSERVED is not set", () => {
    expect(isServed("environments", {})).toBe(true);
  });
});
