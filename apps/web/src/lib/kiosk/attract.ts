import type { components } from "@/lib/core-api";

import { BUNDLED, type Language } from "./strings";

export type Attract = components["schemas"]["AttractScreen"];
type Text = components["schemas"]["LocalizedText"];

/**
 * The opening screen's photo and phrases: the owner's (the store's `attract`,
 * edited in Loja), else the kiosk's own (`public/kiosk/hero.jpg`, `attract.*`).
 * A text with no English keeps the kiosk's English phrase. The button is fixed.
 */
export function attractContent(attract: Attract | undefined, language: Language) {
  const own = BUNDLED[language];
  const pick = (text: Text | undefined, fallback: string) =>
    (language === "en" ? text?.en : text?.["pt-BR"])?.trim() || fallback;
  return {
    image: attract?.image || null,
    tagline: pick(attract?.tagline, own["attract.brandTagline"]),
    title: pick(attract?.title, own["attract.title"]),
    body: pick(attract?.body, own["attract.body"]),
    cta: own["attract.cta"],
  };
}
