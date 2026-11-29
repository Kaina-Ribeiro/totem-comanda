import { describe, expect, it } from "vitest";

import {
  addRange,
  addTable,
  MAX_RANGE,
  readTables,
  removeTable,
  sortTables,
  tableProblems,
} from "./tables";

describe("sortTables", () => {
  it("sorts by number, so 2 comes before 10 (Review Focus 3)", () => {
    expect(sortTables(["10", "2", "1"])).toEqual(["1", "2", "10"]);
  });

  it("does not change the list it is given", () => {
    const tables = ["2", "1"];
    sortTables(tables);
    expect(tables).toEqual(["2", "1"]);
  });
});

describe("addTable", () => {
  it("adds a number, trimmed, in order", () => {
    expect(addTable(["1", "2"], " 7 ")).toEqual({ tables: ["1", "2", "7"] });
    expect(addTable(["1", "10"], "2")).toEqual({ tables: ["1", "2", "10"] });
  });

  it("refuses a table already on the list", () => {
    expect(addTable(["1"], "1")).toEqual({ error: "A mesa 1 já está na lista." });
  });

  it.each(["0", "07", "7a", "", "  ", "10000", "-1", "1.5"])(
    "refuses %j (Review Focus 4)",
    (raw) => expect(addTable([], raw)).toEqual({ error: "Use um número de 1 a 9999." }),
  );

  it("accepts 9999, the largest number", () => {
    expect(addTable([], "9999")).toEqual({ tables: ["9999"] });
  });
});

describe("addRange", () => {
  it("adds only the missing tables, without duplicates (Review Focus 3)", () => {
    const range = addRange(["5", "12"], "1", "20");
    expect("tables" in range && range.tables).toEqual(
      Array.from({ length: 20 }, (_, i) => String(i + 1)),
    );
  });

  it("refuses a reversed range", () => {
    expect(addRange([], "20", "1")).toEqual({
      error: "O primeiro número não pode ser maior que o último.",
    });
  });

  it("adds one table when both ends are the same", () => {
    expect(addRange(["1"], "7", "7")).toEqual({ tables: ["1", "7"] });
  });

  it("refuses more than 200 tables at a time", () => {
    expect(MAX_RANGE).toBe(200);
    expect(addRange([], "1", "9999")).toEqual({ error: "Adicione no máximo 200 mesas por vez." });
    expect(addRange([], "1", "201")).toEqual({ error: "Adicione no máximo 200 mesas por vez." });
    const most = addRange([], "1", "200");
    expect("tables" in most && most.tables).toHaveLength(200);
  });

  it.each([
    ["1", "x"],
    ["x", "5"],
    ["", "5"],
    ["0", "5"],
    ["07", "9"],
  ])("refuses %j to %j", (from, to) => {
    expect(addRange([], from, to)).toEqual({ error: "Use um número de 1 a 9999." });
  });

  it("trims both ends", () => {
    expect(addRange([], " 1 ", " 3 ")).toEqual({ tables: ["1", "2", "3"] });
  });
});

describe("removeTable", () => {
  it("takes the number out", () => {
    expect(removeTable(["1", "2"], "2")).toEqual(["1"]);
  });

  it("leaves the list alone when the number is not there", () => {
    expect(removeTable(["1", "2"], "3")).toEqual(["1", "2"]);
  });
});

describe("readTables", () => {
  it("reads every number field, sorted, as the contract's TableList", () => {
    const form = new FormData();
    form.append("number", "10");
    form.append("number", "2");
    expect(readTables(form)).toEqual({ tables: [{ number: "2" }, { number: "10" }] });
  });

  it("reads an empty list", () => {
    expect(readTables(new FormData())).toEqual({ tables: [] });
  });
});

describe("tableProblems", () => {
  it("names each table with an open check (409)", () => {
    expect(
      tableProblems("TABLE_HAS_OPEN_CHECK", [{ field: "7", message: "open check" }], ["1"]),
    ).toEqual({
      error: "Nada foi salvo: há mesa com conta aberta.",
      problems: ["Mesa 7 tem conta aberta. Feche a conta no app do garçom antes de remover."],
    });
  });

  it("names each bad number by its place in the list sent (422)", () => {
    expect(
      tableProblems("VALIDATION_FAILED", [{ field: "tables[1].number", message: "bad" }], ["1", "0"]),
    ).toEqual({
      error: "Nada foi salvo: há número de mesa inválido.",
      problems: ['"0" não é um número de mesa.'],
    });
  });

  it("still explains a 422 without field errors", () => {
    expect(tableProblems("VALIDATION_FAILED", undefined, ["1"])).toEqual({
      error: "Nada foi salvo: há número de mesa inválido.",
      problems: [],
    });
  });

  it("skips a 422 field it cannot place in the list", () => {
    expect(
      tableProblems("VALIDATION_FAILED", [{ field: "tables[9].number", message: "bad" }], ["1"]),
    ).toEqual({ error: "Nada foi salvo: há número de mesa inválido.", problems: [] });
  });

  it("is not a tables problem otherwise", () => {
    expect(tableProblems("NOT_FOUND", undefined, [])).toBeNull();
  });
});
