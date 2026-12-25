import { beforeEach, describe, expect, it } from "vitest";

import { applyScenario, now } from "../state";
import { call, kitchenToken, ownerToken } from "./call-route";
import { key, type S } from "./http";
import { guestMenu } from "./menu";
import { v2 } from "./state";

const COZINHA = { id: "COZINHA", name: "Cozinha", paperColumns: 48, printTickets: false, isDefault: true };
const BAR = { id: "BAR", name: "Bar", paperColumns: 32, printTickets: true };

let token: string;

const list = () => call("GET", "/v2/admin/environments", { token }).body as S["Environment"][];
const put = (id: string, body: object) => call("PUT", `/v2/admin/environments/${id}`, { token, body });
const remove = (id: string) => call("DELETE", `/v2/admin/environments/${id}`, { token });

const items = () => call("GET", "/v2/admin/items", { token }).body as S["PosEntityItem"][];
const item = (id: string) => items().find((i) => i.id === id)!;
/** Saves item 1001 as it is, with `environmentIds` as given (`undefined` leaves the field out). */
function saveItem(environmentIds?: unknown) {
  const { environmentIds: _, ...rest } = item("1001");
  const body = environmentIds === undefined ? rest : { ...rest, environmentIds };
  return call("PUT", "/v2/admin/items/1001", { token, body });
}

describe("environments", () => {
  beforeEach(() => {
    applyScenario("afternoon");
    token = ownerToken();
  });

  it("starts with the built-in COZINHA", () => {
    expect(list()).toEqual([COZINHA]);
  });

  it("creates one after COZINHA, without surrounding spaces and never default", () => {
    const saved = { ...BAR, isDefault: false };
    expect(put("BAR", { ...BAR, name: "  Bar ", isDefault: true })).toMatchObject({ status: 200, body: saved });
    expect(list()).toEqual([COZINHA, saved]);
  });

  it("replaces one in place, and renames COZINHA, which stays the default", () => {
    put("BAR", BAR);
    put("COZINHA", { id: "COZINHA", name: "Chapa", paperColumns: 32, printTickets: true });
    put("BAR", { ...BAR, paperColumns: 48 });
    expect(list()).toEqual([
      { id: "COZINHA", name: "Chapa", paperColumns: 32, printTickets: true, isDefault: true },
      { ...BAR, paperColumns: 48, isDefault: false },
    ]);
  });

  it.each([
    ["a duplicate name ignoring case", { ...BAR, name: "cOZINHA" }, "name", "another environment already has this name"],
    ["a blank name", { ...BAR, name: "   " }, "name", "must not be blank"],
    ["a name over 40 characters", { ...BAR, name: "x".repeat(41) }, "name", expect.any(String)],
    ["an id that is not the path's", { ...BAR, id: "COPA" }, "id", "the body id must be the path id"],
    ["a paper width of its own", { ...BAR, paperColumns: 40 }, "paperColumns", expect.any(String)],
    ["no printTickets", { id: "BAR", name: "Bar", paperColumns: 32 }, "printTickets", expect.any(String)],
  ])("refuses %s", (_case, body, field, message) => {
    expect(put("BAR", body)).toMatchObject({ status: 422, body: { code: "VALIDATION_FAILED", errors: [{ field, message }] } });
    expect(list()).toEqual([COZINHA]);
  });

  it("deletes one that no item uses", () => {
    put("BAR", BAR);
    expect(remove("BAR")).toEqual({ status: 204 });
    expect(list()).toEqual([COZINHA]);
  });

  it("never deletes COZINHA, and does not find an unknown one", () => {
    expect(remove("COZINHA")).toMatchObject({
      status: 422,
      body: { code: "VALIDATION_FAILED", errors: [{ field: "id", message: "the default environment cannot be deleted" }] },
    });
    expect(remove("COPA")).toMatchObject({ status: 404, body: { code: "NOT_FOUND" } });
    expect(list()).toEqual([COZINHA]);
  });

  it("refuses to delete one an item lists", () => {
    put("BAR", BAR);
    saveItem(["BAR"]);
    expect(remove("BAR")).toMatchObject({
      status: 422,
      body: {
        code: "MENU_INVALID",
        errors: [
          {
            field: "environmentIds",
            message: "environment BAR does not exist",
            rule: "MISSING_LINK",
            entity: { type: "ITEM", id: "1001" },
          },
        ],
      },
    });
    expect(list()).toHaveLength(2);
  });

  it("serves the same list to the kitchen device, and only to a signed-in one", () => {
    put("BAR", BAR);
    expect(call("GET", "/v2/kitchen/environments", { token: kitchenToken() })).toMatchObject({ status: 200, body: list() });
    expect(call("GET", "/v2/kitchen/environments")).toMatchObject({ status: 401 });
  });

  it("forgets them with the scenario", () => {
    put("BAR", BAR);
    applyScenario("afternoon");
    token = ownerToken();
    expect(list()).toEqual([COZINHA]);
  });
});

describe("an item's environments", () => {
  beforeEach(() => {
    applyScenario("afternoon");
    token = ownerToken();
    put("BAR", BAR);
  });

  it("reads a stored item without them as COZINHA", () => {
    expect(item("1001").environmentIds).toEqual(["COZINHA"]);
  });

  it.each([["absent", undefined], ["null", null]])("saves %s as COZINHA", (_case, environmentIds) => {
    saveItem(["BAR"]);
    expect(saveItem(environmentIds)).toMatchObject({ status: 200, body: { environmentIds: ["COZINHA"] } });
    expect(item("1001").environmentIds).toEqual(["COZINHA"]);
  });

  it("collapses duplicates", () => {
    expect(saveItem(["BAR", "COZINHA", "BAR"])).toMatchObject({ body: { environmentIds: ["BAR", "COZINHA"] } });
    expect(item("1001").environmentIds).toEqual(["BAR", "COZINHA"]);
  });

  it.each([["an empty list", []], ["a null element", ["BAR", null]]])("refuses %s", (_case, environmentIds) => {
    expect(saveItem(environmentIds)).toMatchObject({
      status: 422,
      body: { code: "VALIDATION_FAILED", errors: [{ field: "environmentIds" }] },
    });
  });

  it("refuses an unknown id as a missing link", () => {
    expect(saveItem(["COPA"])).toMatchObject({
      status: 422,
      body: { code: "MENU_INVALID", errors: [{ field: "environmentIds", rule: "MISSING_LINK", entity: { id: "1001" } }] },
    });
    expect(item("1001").environmentIds).toEqual(["COZINHA"]);
  });

  it("never sends them on the guest menu", () => {
    saveItem(["BAR"]);
    const menu = guestMenu(now(), "pt-BR")!;
    expect(menu.entities.some((e) => e.id === "1001")).toBe(true);
    expect(menu.entities.filter((e) => "environmentIds" in e)).toEqual([]);
    expect((v2().entities.get(key("ITEM", "1001")) as S["PosEntityItem"]).environmentIds).toEqual(["BAR"]);
  });
});
