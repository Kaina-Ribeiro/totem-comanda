import { describe, expect, it } from "vitest";

import { attractContent } from "./attract";
import { BUNDLED } from "./strings";

describe("attractContent (store attract, contract 2.2.0)", () => {
  it("keeps the kiosk's own photo and phrases when nothing is set", () => {
    for (const attract of [undefined, null, {}]) {
      expect(attractContent(attract, "pt-BR")).toEqual({
        image: null,
        tagline: BUNDLED["pt-BR"]["attract.brandTagline"],
        title: BUNDLED["pt-BR"]["attract.title"],
        body: BUNDLED["pt-BR"]["attract.body"],
        cta: BUNDLED["pt-BR"]["attract.cta"],
      });
    }
  });

  it("uses the owner's photo and phrases in each language", () => {
    const attract = {
      image: "/media/img-1.jpg",
      tagline: { "pt-BR": "Desde 1990", en: "Since 1990" },
      title: { "pt-BR": "Pastel\nquentinho.", en: "Hot\npastel." },
      body: { "pt-BR": "Peça aqui.", en: "Order here." },
    };
    expect(attractContent(attract, "pt-BR")).toMatchObject({
      image: "/media/img-1.jpg",
      tagline: "Desde 1990",
      title: "Pastel\nquentinho.",
      body: "Peça aqui.",
    });
    expect(attractContent(attract, "en")).toMatchObject({ tagline: "Since 1990", title: "Hot\npastel.", body: "Order here." });
  });

  it("shows the kiosk's own English phrase for a text with no English, and its own text for a blank one", () => {
    const attract = { title: { "pt-BR": "Pastel quentinho." }, body: { "pt-BR": "  " } };
    expect(attractContent(attract, "en").title).toBe(BUNDLED.en["attract.title"]);
    expect(attractContent(attract, "pt-BR").title).toBe("Pastel quentinho.");
    expect(attractContent(attract, "pt-BR").body).toBe(BUNDLED["pt-BR"]["attract.body"]);
  });
});
