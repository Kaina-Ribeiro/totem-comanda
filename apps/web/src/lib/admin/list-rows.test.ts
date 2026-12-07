import { describe, expect, it } from "vitest";

import type { AdminItem, Section } from "./catalogue-form";
import { hoursText } from "./hours";
import { categoryCount, itemHref } from "./list-rows";

const item = (id: string, available = true) => ({ id, type: "ITEM", name: id, price: 1, available, links: [] }) as AdminItem;
const section = (links: Array<[string, string]>) =>
  ({ id: "s", type: "CATEGORY", name: "S", links: links.map(([type, id]) => ({ type, id })) }) as Section;

describe("categoryCount (COM-192)", () => {
  const items = [item("a"), item("b"), item("c", false)];
  it("says how many products can be sold", () => {
    expect(categoryCount({ items }, section([["ITEM", "a"], ["ITEM", "b"]]))).toBe("2 itens · todos disponíveis");
    expect(categoryCount({ items }, section([["ITEM", "c"]]))).toBe("1 item · todos esgotados");
    expect(categoryCount({ items }, section([["ITEM", "a"], ["ITEM", "c"], ["IMAGE", "x"]]))).toBe(
      "2 itens · 1 de 2 disponível",
    );
  });

  it("counts subcategories, and an empty one is Vazia", () => {
    expect(categoryCount({ items }, section([["CATEGORY", "x"]]))).toBe("1 subcategoria");
    expect(categoryCount({ items }, section([]))).toBe("Vazia");
  });
});

describe("itemHref (COM-192)", () => {
  it("keeps where the item was opened from", () => {
    expect(itemHref("a b", { sectionId: "pasteis", menuId: "tarde" })).toBe("/admin/itens/a%20b?categoria=pasteis&cardapio=tarde");
    expect(itemHref("a")).toBe("/admin/itens/a");
  });
});

describe("hoursText (COM-192, canvas A10)", () => {
  const w = (dayOfWeek: string, open: string, close: string) => ({ dayOfWeek, open: `${open}:00`, close: `${close}:00` }) as never;
  it("groups days with the same window", () => {
    const week = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"].map((d) => w(d, "06:00", "11:00"));
    expect(hoursText([...week, w("SATURDAY", "07:00", "12:00")])).toBe("Seg a sex, 06:00 – 11:00 · Sáb, 07:00 – 12:00");
  });

  it("says Todos os dias, and lists loose days", () => {
    const all = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"].map((d) => w(d, "06:00", "22:00"));
    expect(hoursText(all)).toBe("Todos os dias, 06:00 – 22:00");
    expect(hoursText([w("MONDAY", "06:00", "11:00"), w("WEDNESDAY", "06:00", "11:00")])).toBe("Seg, Qua, 06:00 – 11:00");
    expect(hoursText([])).toBe("");
  });
});
