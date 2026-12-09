import { describe, expect, it } from "vitest";

import type { AdminItem, Section } from "./catalogue-form";
import { hoursText } from "./hours";
import { categoryCount, categoryRow, itemHref, kioskGap } from "./list-rows";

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

describe("kioskGap (COM-193)", () => {
  const items = [item("a"), item("c", false)];
  const sec = (id: string, links: Array<[string, string]>, available?: boolean) =>
    ({ ...section(links), id, name: id, ...(available === undefined ? {} : { available }) }) as Section;

  it("is null while the kiosk shows the category, even with every product sold out", () => {
    expect(kioskGap({ items, sections: [] }, sec("s", [["ITEM", "a"]]))).toBeNull();
    expect(kioskGap({ items, sections: [] }, sec("s", [["ITEM", "c"]]))).toBeNull();
  });

  it("says a hidden category is gone", () => {
    expect(kioskGap({ items, sections: [] }, sec("s", [["ITEM", "a"]], false))).toBe("Não aparece no totem: desligada");
  });

  it("says an empty category is gone, counting empty or hidden subcategories and missing products as nothing", () => {
    const empty = sec("empty", []);
    const hidden = sec("hidden", [["ITEM", "a"]], false);
    const sections = [empty, hidden];
    expect(kioskGap({ items, sections }, sec("s", [["IMAGE", "x"]]))).toBe("Não aparece no totem: sem itens");
    expect(kioskGap({ items, sections }, sec("s", [["CATEGORY", "empty"], ["CATEGORY", "hidden"]]))).toBe("Não aparece no totem: sem itens");
    expect(kioskGap({ items, sections }, sec("s", [["ITEM", "gone"], ["SIZED_ITEM", "a"]]))).toBe("Não aparece no totem: sem itens");
  });

  it("follows subcategories and stops at a loop", () => {
    const full = sec("full", [["ITEM", "a"]]);
    const loopA = sec("loopA", [["CATEGORY", "loopB"]]);
    const loopB = sec("loopB", [["CATEGORY", "loopA"]]);
    const sections = [full, loopA, loopB];
    expect(kioskGap({ items, sections }, sec("s", [["CATEGORY", "full"]]))).toBeNull();
    expect(kioskGap({ items, sections }, loopA)).toBe("Não aparece no totem: sem itens");
  });

  it("puts the warning on a category row instead of Indisponível", () => {
    const hidden = sec("hidden", [["ITEM", "a"]], false);
    const row = categoryRow({ items, sections: [hidden], groups: [], swapSells: [], images: [] }, { type: "CATEGORY", id: "hidden" }, { kind: "Categoria" });
    expect(row.warning).toBe("Não aparece no totem: desligada");
    expect(row.unavailable).toBe(false);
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
