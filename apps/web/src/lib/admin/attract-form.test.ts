import { describe, expect, it } from "vitest";

import { type Opening, openingAsTyped, readAttract } from "./attract-form";

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

describe("readAttract (Loja → Tela de abertura)", () => {
  it("is null when nothing is set: the kiosk keeps its own screen", () => {
    expect(readAttract(form({ "attractTitle.pt": "  ", "attractTitle.en": "" }), null)).toEqual({ attract: null });
  });

  it("reads the photo and each phrase, English only when written, line breaks as \\n", () => {
    const read = readAttract(
      form({
        "attractTitle.pt": "O melhor pastel\r\nda cidade.",
        "attractTitle.en": "The best pastel\r\nin town.",
        "attractBody.pt": "Sem fila.",
        "attractTagline.pt": "",
      }),
      "/media/img-1.jpg",
    );
    expect(read).toEqual({
      attract: {
        image: "/media/img-1.jpg",
        title: { "pt-BR": "O melhor pastel\nda cidade.", en: "The best pastel\nin town." },
        body: { "pt-BR": "Sem fila." },
      },
    });
  });

  it("refuses English without Portuguese, naming the phrase", () => {
    expect(readAttract(form({ "attractBody.en": "No queue." }), null)).toEqual({
      error: "Escreva a frase abaixo do título da tela de abertura em português também.",
    });
  });

  it("'Voltar ao padrão' clears everything, photo included", () => {
    expect(readAttract(form({ attractReset: "on", "attractTitle.pt": "Oi" }), "/media/img-1.jpg")).toEqual({ attract: null });
  });
});

describe("openingAsTyped (the preview of Loja → Tela de abertura)", () => {
  const saved: Opening = {
    brand: "Loja salva",
    logo: "/media/logo.png",
    attract: { image: "/media/capa.jpg", title: { "pt-BR": "Salvo" } },
    english: false,
  };
  const none = { logo: null, cover: null };

  it("reads the name, the phrases and the languages as typed, keeping the saved photo and logo", () => {
    const typed = openingAsTyped(form({ name: " Pastéis da Ana ", "attractTitle.pt": "Oi\r\nvocê", english: "on" }), none, saved);
    expect(typed).toEqual({
      brand: "Pastéis da Ana",
      logo: "/media/logo.png",
      english: true,
      attract: { image: "/media/capa.jpg", title: { "pt-BR": "Oi\nvocê" } },
    });
  });

  it("shows an English phrase before its Portuguese is written, unlike a save", () => {
    expect(openingAsTyped(form({ "attractBody.en": "No queue." }), none, saved).attract).toEqual({
      image: "/media/capa.jpg",
      body: { "pt-BR": "", en: "No queue." },
    });
  });

  it("takes the photo and logo just picked over 'Tirar', and 'Tirar' over the saved ones", () => {
    const removed = { removeCover: "on", removeLogo: "on" };
    const gone = openingAsTyped(form(removed), none, saved);
    expect([gone.logo, gone.attract?.image]).toEqual([null, undefined]);
    const picked = openingAsTyped(form(removed), { logo: "blob:logo", cover: "blob:capa" }, saved);
    expect([picked.logo, picked.attract?.image]).toEqual(["blob:logo", "blob:capa"]);
  });

  it("goes back to the kiosk's own photo and texts with 'Voltar ao padrão', keeping the logo", () => {
    const typed = openingAsTyped(form({ attractReset: "on", "attractTitle.pt": "Oi" }), none, saved);
    expect([typed.attract, typed.logo]).toEqual([null, "/media/logo.png"]);
  });
});
