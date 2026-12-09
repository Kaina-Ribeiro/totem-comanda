import { describe, expect, it } from "vitest";

import { readAttract } from "./attract-form";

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
