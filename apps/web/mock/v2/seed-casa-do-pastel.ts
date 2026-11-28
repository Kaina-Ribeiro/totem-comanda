// A Casa do Pastel's menu, the first client (COM-176), so the kiosk demo shows its food.
// Names come from its Instagram flyers (28 Nov 2026) where they could be read; every price
// and the calabresa, palmito and pizza flavours are invented until the printed menu arrives.
// Photos live in mock/media/casa-do-pastel (800x600 JPEG), cropped from two screenshots of
// the Instagram grid, so they are low resolution; three pastel photos are mirrored copies.

import type { Entity, S } from "./http.ts";

const link = (type: S["PosEntityType"], id: string): S["Link"] => ({ type, id });

type Row = [slug: string, name: string, english: string, price: number, description?: string, english_description?: string];
type Category = { id: string; name: string; english: string; items: Row[] };

const CATEGORIES: Category[] = [
  {
    id: "CP-pasteis",
    name: "Pastéis",
    english: "Pastéis",
    items: [
      ["pastel-de-carne", "Pastel de Carne", "Beef Pastel", 12],
      ["pastel-de-queijo", "Pastel de Queijo", "Cheese Pastel", 12],
      ["pastel-de-frango", "Pastel de Frango", "Chicken Pastel", 12],
      ["pastel-caldo-de-cana", "Pastel + Caldo de Cana", "Pastel + Sugarcane Juice", 18, "O combo perfeito!", "The perfect combo!"],
      ["pastel-de-calabresa", "Pastel de Calabresa", "Calabresa Sausage Pastel", 12],
      ["pastel-de-palmito", "Pastel de Palmito", "Heart of Palm Pastel", 12],
      ["pastel-de-pizza", "Pastel de Pizza", "Pizza Pastel", 12],
    ],
  },
  {
    id: "CP-almoco",
    name: "Almoço",
    english: "Lunch",
    items: [
      ["panqueca", "Panqueca", "Stuffed Crêpe", 28],
      ["carne-de-panela", "Carne de Panela", "Beef Stew", 30],
      ["contra-file-com-fritas", "Contra-filé com Fritas", "Sirloin Steak with Fries", 34],
      ["parmegiana-com-fritas", "Parmegiana com Fritas", "Parmigiana with Fries", 32],
    ],
  },
  {
    id: "CP-lanches",
    name: "Lanches",
    english: "Sandwiches",
    items: [["x-salada", "X-Salada", "Cheeseburger with Salad", 18]],
  },
  {
    id: "CP-salgados",
    name: "Salgados",
    english: "Savoury Snacks",
    items: [
      ["croquete", "Croquete", "Croquette", 7],
      ["empada", "Empada", "Savoury Pie", 7],
      ["fatia-de-pizza", "Fatia de Pizza", "Pizza Slice", 10],
    ],
  },
  {
    id: "CP-caldo",
    name: "Caldo de Cana",
    english: "Sugarcane Juice",
    items: [["caldo-de-cana", "Caldo de Cana", "Sugarcane Juice", 8, "100% natural.", "100% natural."]],
  },
];

/** Category ids in menu order, for the scheduled menus' roots. */
export const PASTEL_CATEGORY_IDS = CATEGORIES.map((c) => c.id);

/** Media file name → file in mock/media/casa-do-pastel. */
export const PASTEL_MEDIA: string[] = CATEGORIES.flatMap((c) => c.items.map(([slug]) => `cp-${slug}.jpg`));

export function pastelEntities(): Entity[] {
  return CATEGORIES.flatMap((c): Entity[] => [
    {
      id: c.id,
      name: c.name,
      type: "CATEGORY",
      available: true,
      links: [link("IMAGE", c.id), ...c.items.map(([slug]) => link("ITEM", `CP-${slug}`))],
      translations: { en: { name: c.english } },
    },
    // A category shows its first item's photo.
    { id: c.id, name: c.name, type: "IMAGE", url: `/media/cp-${c.items[0][0]}.jpg`, altText: null, links: [] },
    ...c.items.flatMap(([slug, name, english, price, description, englishDescription]): Entity[] => [
      {
        id: `CP-${slug}`,
        name,
        type: "ITEM",
        price,
        available: true,
        plu: `CP-${slug}`,
        ...(description ? { description } : {}),
        links: [link("IMAGE", `CP-${slug}`)],
        translations: { en: englishDescription ? { name: english, description: englishDescription } : { name: english } },
      },
      { id: `CP-${slug}`, name, type: "IMAGE", url: `/media/cp-${slug}.jpg`, altText: name, links: [] },
    ]),
  ]);
}
