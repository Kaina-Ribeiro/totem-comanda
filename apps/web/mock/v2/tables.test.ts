import { beforeEach, describe, expect, it } from "vitest";

import { applyScenario } from "../state";
import type { S } from "./http";
import { placeTableOrder } from "./orders";
import { listTables, replaceTables } from "./tables";

const items: S["OrderItem"][] = [{ id: "1001", quantity: 1, uniqueId: 1 }];

describe("tables (waiter app support)", () => {
  beforeEach(() => {
    applyScenario("afternoon");
  });

  it("starts with tables 1 to 20, sorted as integers", () => {
    expect(listTables().tables.map((t) => t.number)).toEqual(Array.from({ length: 20 }, (_, i) => String(i + 1)));
  });

  it("replaces the whole list and answers it sorted", () => {
    const reply = replaceTables({ tables: [{ number: "10" }, { number: "2" }] });
    expect(reply).toMatchObject({ status: 200, body: { tables: [{ number: "2" }, { number: "10" }] } });
    expect(listTables().tables.map((t) => t.number)).toEqual(["2", "10"]);
  });

  it.each(["0", "07", "7a", "", "10000"])("refuses the number %j", (number) => {
    expect(replaceTables({ tables: [{ number: "1" }, { number }] })).toMatchObject({
      status: 422,
      body: { code: "VALIDATION_FAILED", errors: [{ field: "tables[1].number" }] },
    });
    expect(listTables().tables).toHaveLength(20);
  });

  it("refuses a repeated number", () => {
    expect(replaceTables({ tables: [{ number: "3" }, { number: "3" }] })).toMatchObject({
      status: 422,
      body: { errors: [{ field: "tables[1].number" }] },
    });
  });

  it("refuses a body that is not a table list", () => {
    expect(replaceTables({ tables: "1" })).toMatchObject({ status: 422, body: { code: "VALIDATION_FAILED" } });
    expect(replaceTables(null)).toMatchObject({ status: 422 });
  });

  it("refuses to remove a table with an open check, and saves nothing", () => {
    placeTableOrder("7", items);
    expect(replaceTables({ tables: [{ number: "1" }] })).toMatchObject({
      status: 409,
      body: { code: "TABLE_HAS_OPEN_CHECK", errors: [{ field: "7" }] },
    });
    expect(listTables().tables).toHaveLength(20);
  });

  it("keeps a table with an open check when it stays on the list", () => {
    placeTableOrder("7", items);
    expect(replaceTables({ tables: [{ number: "7" }, { number: "21" }] })).toMatchObject({ status: 200 });
  });
});
