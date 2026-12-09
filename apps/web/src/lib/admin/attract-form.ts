import type { components } from "@/lib/core-api";

import { checked } from "./form";

type Attract = components["schemas"]["AttractScreen"];
type Text = components["schemas"]["LocalizedText"];

/** The opening screen's phrases in Loja: form field prefix → name in the owner's words. */
export const ATTRACT_TEXTS = [
  { key: "tagline", field: "attractTagline", label: "o subtítulo" },
  { key: "title", field: "attractTitle", label: "o título" },
  { key: "body", field: "attractBody", label: "a frase abaixo do título" },
] as const;

// A textarea posts its line breaks as \r\n; the kiosk breaks the title on \n.
const read = (form: FormData, name: string) =>
  String(form.get(name) ?? "").replace(/\r\n?/g, "\n").trim();

/**
 * The "Tela de abertura" card of Loja → the store's `attract`. `image` is the
 * cover photo the action settled (a new upload, the one kept, or null). A
 * phrase left empty in Portuguese keeps the kiosk's own; nothing set at all, or
 * "Voltar ao padrão", is null. English alone is refused: the kiosk shows it
 * only next to the Portuguese.
 */
export function readAttract(form: FormData, image: string | null): { attract: Attract } | { error: string } {
  if (checked(form, "attractReset")) return { attract: null };
  const attract: NonNullable<Attract> = {};
  for (const { key, field, label } of ATTRACT_TEXTS) {
    const pt = read(form, `${field}.pt`);
    const en = read(form, `${field}.en`);
    if (!pt && en) return { error: `Escreva ${label} da tela de abertura em português também.` };
    if (pt) attract[key] = { "pt-BR": pt, ...(en ? { en } : {}) } satisfies Text;
  }
  if (image) attract.image = image;
  return { attract: Object.keys(attract).length ? attract : null };
}
