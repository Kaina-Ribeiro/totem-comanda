import { describe, expect, it } from "vitest";

import { describeMenuErrors, describeUses, type MenuProblem } from "./menu-errors";

const NAMES: Record<string, string> = {
  "MODIFIERS:M-SAUCE": "Escolha o molho",
  "MODIFIERS:M-EXTRAS": "Adicionais",
  "SWAP_SELL:SS-1": "Turbine seu hambúrguer",
  "COMBO_MEAL:3001": "Combo hambúrguer",
  "CATEGORY:100": "Hambúrgueres",
  "ITEM:1001": "Hambúrguer clássico",
};
const nameOf = (type: string, id: string) => NAMES[`${type}:${id}`];

const problem = (rule: MenuProblem["rule"], type: string, id: string, field = "links", message = "x"): MenuProblem => ({
  field,
  message,
  rule,
  entity: { type: type as NonNullable<MenuProblem["entity"]>["type"], id },
});

describe("describeMenuErrors (MENU_INVALID, Review Focus 3)", () => {
  it("says which group has no option, by name", () => {
    expect(describeMenuErrors([problem("EMPTY_GROUP", "MODIFIERS", "M-SAUCE")], nameOf)).toEqual([
      "Grupo “Escolha o molho”: precisa de pelo menos uma opção.",
    ]);
  });

  it("names the target of a broken link when it is known (a refused delete)", () => {
    expect(
      describeMenuErrors(
        [problem("MISSING_LINK", "ITEM", "1001", "links[1]", "MODIFIERS M-EXTRAS does not exist")],
        nameOf,
      ),
    ).toEqual(["Item “Hambúrguer clássico”: liga a “Adicionais”, que não existe mais."]);
  });

  it("keeps the message of a broken link to something unknown", () => {
    expect(
      describeMenuErrors(
        [problem("MISSING_LINK", "MODIFIERS", "M-EXTRAS", "links[3]", "ITEM X-NOPE does not exist")],
        nameOf,
      ),
    ).toEqual(["Grupo “Adicionais”: liga a algo que não existe mais (ITEM X-NOPE does not exist)."]);
  });

  it("explains every rule", () => {
    const lines = describeMenuErrors(
      [
        problem("EMPTY_SWAP_SELL", "SWAP_SELL", "SS-1"),
        problem("LOOP", "CATEGORY", "100"),
        problem("COMBO_INCOMPLETE", "COMBO_MEAL", "3001"),
        problem("INVALID_ID", "ITEM", "a::b", "id"),
        problem("LINK_NOT_ALLOWED", "ITEM", "1001"),
        problem("DUPLICATE_PRODUCT_ID", "ITEM", "1001", "id"),
        problem("ID_MISMATCH", "ITEM", "1001", "id"),
      ],
      nameOf,
    );
    expect(lines).toEqual([
      "Oferta de troca “Turbine seu hambúrguer”: precisa de pelo menos um produto.",
      "Categoria “Hambúrgueres”: volta para ela mesma (um dentro do outro em círculo).",
      "Combo “Combo hambúrguer”: precisa de um prato principal e pelo menos um acompanhamento.",
      "Item “a::b”: código inválido (não pode ter “:”).",
      "Item “Hambúrguer clássico”: essa ligação não é permitida.",
      "Item “Hambúrguer clássico”: outro produto já usa esse código.",
      "Item “Hambúrguer clássico”: o código não confere. Recarregue a página.",
    ]);
  });

  it("names the option that is in two groups of the same item (COM-185)", () => {
    expect(
      describeMenuErrors([problem("LINK_NOT_ALLOWED", "COMBO_MEAL", "3001", "links", "1001 is in two groups of 3001")], nameOf),
    ).toEqual(["Combo “Combo hambúrguer”: a opção “Hambúrguer clássico” ficaria em dois grupos dele. Deixe em um só."]);
  });

  it("falls back to the id when the entity has no known name", () => {
    expect(describeMenuErrors([problem("EMPTY_GROUP", "COMBO_SIDE", "S-9")], nameOf)).toEqual([
      "Grupo “S-9”: precisa de pelo menos uma opção.",
    ]);
  });

  it("keeps an entry without a rule readable", () => {
    expect(describeMenuErrors([{ field: "root[0]", message: "bad root" } as MenuProblem], nameOf)).toEqual([
      "root[0]: bad root",
    ]);
  });
});

describe("describeUses (a refused delete, COM-184)", () => {
  it("lists once each place that still uses what the owner wants to delete", () => {
    expect(
      describeUses(
        [
          problem("MISSING_LINK", "CATEGORY", "100", "links[0]", "ITEM 1001 does not exist"),
          problem("MISSING_LINK", "SWAP_SELL", "SS-1", "links[0]", "ITEM 1001 does not exist"),
          problem("MISSING_LINK", "CATEGORY", "100", "links[4]", "ITEM 1001 does not exist"),
        ],
        nameOf,
      ),
    ).toEqual(["Categoria “Hambúrgueres”", "Oferta de troca “Turbine seu hambúrguer”"]);
  });

  it("lists only the item that ticks the environment being deleted (contract 2.6.0)", () => {
    expect(
      describeUses([problem("MISSING_LINK", "ITEM", "1001", "environmentIds", "environment BAR does not exist")], nameOf),
    ).toEqual(["Item “Hambúrguer clássico”"]);
  });

  it("sends the owner to the menus page for a category on a menu", () => {
    expect(
      describeUses([problem("MISSING_LINK", "CATEGORY", "100", "menus[almoco].root[2]", "CATEGORY 100 does not exist")], nameOf),
    ).toEqual(["Um cardápio (página Cardápios)"]);
  });

  it("explains any other broken rule as a save does", () => {
    expect(describeUses([problem("EMPTY_GROUP", "MODIFIERS", "M-SAUCE")], nameOf)).toEqual([
      "Grupo “Escolha o molho”: precisa de pelo menos uma opção.",
    ]);
  });
});

describe("describeMenuErrors: environments (contract 2.6.0)", () => {
  it("says in pt-BR that the item lists an environment that is gone", () => {
    const lines = describeMenuErrors(
      [
        {
          field: "environmentIds",
          message: "environment BAR does not exist",
          rule: "MISSING_LINK",
          entity: { type: "ITEM", id: "suco" },
        },
      ],
      () => "Suco",
    );

    expect(lines).toEqual(["Item “Suco”: marca um ambiente que não existe mais. Recarregue a página."]);
  });
});
