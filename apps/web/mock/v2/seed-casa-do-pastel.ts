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
    // Sold in sizes (SIZES below), so its own price is 0.
    items: [["caldo-de-cana", "Caldo de Cana", "Sugarcane Juice", 0, "100% natural.", "100% natural."]],
  },
];

type Size = [slug: string, name: string, price: number, takeOutPrice: number];

/**
 * Items sold in sizes: the row's item becomes a SIZED_ITEM linking these. The take-out
 * price is R$ 1,00 more, the packaging, instead of a paid "Embalagem viagem" extra
 * (design 2026-12-09, 4.2 and 6).
 */
const SIZES: Record<string, Size[]> = {
  "caldo-de-cana": [
    ["300ml", "300 ml", 6, 7],
    ["500ml", "500 ml", 10, 11],
  ],
};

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
      links: [link("IMAGE", c.id), ...c.items.map(([slug]) => link(SIZES[slug] ? "SIZED_ITEM" : "ITEM", `CP-${slug}`))],
      translations: { en: { name: c.english } },
    },
    // A category shows its first item's photo.
    { id: c.id, name: c.name, type: "IMAGE", url: `/media/cp-${c.items[0][0]}.jpg`, altText: null, links: [] },
    ...c.items.flatMap(([slug, name, english, price, description, englishDescription]): Entity[] => {
      const sizes = SIZES[slug] ?? [];
      return [
        {
          id: `CP-${slug}`,
          name,
          type: sizes.length ? "SIZED_ITEM" : "ITEM",
          price: sizes.length ? 0 : price,
          available: true,
          plu: `CP-${slug}`,
          ...(description ? { description } : {}),
          links: [...sizes.map(([size]) => link("ITEM", `CP-${slug}-${size}`)), link("IMAGE", `CP-${slug}`)],
          translations: { en: englishDescription ? { name: english, description: englishDescription } : { name: english } },
        },
        ...sizes.map(
          ([size, sizeName, sizePrice, takeOut]): Entity => ({
            id: `CP-${slug}-${size}`,
            name: sizeName,
            type: "ITEM",
            price: sizePrice,
            takeOutPriceOverride: takeOut,
            available: true,
            plu: `CP-${slug}-${size}`,
            links: [],
            translations: { en: { name: sizeName } },
          }),
        ),
        { id: `CP-${slug}`, name, type: "IMAGE", url: `/media/cp-${slug}.jpg`, altText: name, links: [] },
      ];
    }),
  ]);
}
