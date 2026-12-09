import { describe, expect, it } from "vitest";

import { AdminApiError } from "./session";
import { readItem, readSection } from "./catalogue-form";
import { readPrice, priceField, FIELD_ERROR } from "./form";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};

const fail = (fn: () => unknown): AdminApiError => {
  try {
    fn();
  } catch (error) {
    if (error instanceof AdminApiError) return error;
    throw error;
  }
  throw new Error("expected a failure");
};

describe("readers name the field that failed (COM-188)", () => {
  it("a bad price names the price field", () => {
    const error = fail(() =>
      readItem(form({ type: "ITEM", "name.pt": "Pão", price: "1e3", available: "on" }), null),
    );
    expect(error.code).toBe("VALIDATION_FAILED");
    expect(error.field).toBe("price");
    expect(error.detail).toBe("preço");
  });

  it("an empty name names name.pt", () => {
    const error = fail(() => readSection(form({ "name.pt": "  " }), null));
    expect(error.field).toBe("name.pt");
  });

  it("a bad hour names its own field", () => {
    const error = fail(() => readSection(form({ "name.pt": "Doces", "hours.on": "on", "MONDAY.open": "on", "MONDAY.start": "25:00", "MONDAY.end": "11:00" }), null));
    expect(error.field).toBe("MONDAY.start");
  });

  it("a bad option number names that option's row field", () => {
    const error = fail(() =>
      readItem(form({ type: "ITEM", "name.pt": "Pão", price: "2", available: "on", ageRestriction: "x" }), null),
    );
    expect(error.field).toBe("ageRestriction");
  });

  it("a price on a read-only check still names its field", () => {
    expect(readPrice("9,50")).toBe(9.5);
    const error = fail(() => priceField(form({ price: "-1" }), "price", "preço"));
    expect(error.field).toBe("price");
  });
});

describe("the field message", () => {
  it("is short and says to check the field", () => {
    expect(FIELD_ERROR).toBe("Confira este campo.");
  });
});
