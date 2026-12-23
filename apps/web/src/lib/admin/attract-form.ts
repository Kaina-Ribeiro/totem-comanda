import type { components } from "@/lib/core-api";

import { checked, text } from "./form-values";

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

const readPhrase = (form: FormData, field: string) => ({
  pt: read(form, `${field}.pt`),
  en: read(form, `${field}.en`),
});

const phrase = (pt: string, en: string): Text => ({ "pt-BR": pt, ...(en ? { en } : {}) });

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
    const { pt, en } = readPhrase(form, field);
    if (!pt && en) return { error: `Escreva ${label} da tela de abertura em português também.` };
    if (pt) attract[key] = phrase(pt, en);
  }
  if (image) attract.image = image;
  return { attract: Object.keys(attract).length ? attract : null };
}

/** What the kiosk's opening screen is drawn from. */
export type Opening = { brand: string; logo: string | null; attract: Attract; english: boolean };

/** Addresses of the files picked in the form and not saved yet. */
export type PickedFiles = { logo: string | null; cover: string | null };

/**
 * The phrases as typed, unvalidated: an English one shows before its Portuguese
 * is written (`readAttract` refuses it only on save).
 */
function typedAttract(form: FormData, image: string | null): Attract {
  if (checked(form, "attractReset")) return null;
  const attract: NonNullable<Attract> = {};
  for (const { key, field } of ATTRACT_TEXTS) {
    const { pt, en } = readPhrase(form, field);
    if (pt || en) attract[key] = phrase(pt, en);
  }
  if (image) attract.image = image;
  return attract;
}

/**
 * The opening screen Loja's form would show if saved now, for its preview. A
 * file just picked wins over "Tirar", as on save.
 */
export function openingAsTyped(form: FormData, picked: PickedFiles, saved: Opening): Opening {
  const logo = picked.logo ?? (checked(form, "removeLogo") ? null : saved.logo);
  const cover = picked.cover ?? (checked(form, "removeCover") ? null : (saved.attract?.image ?? null));
  return { brand: text(form, "name"), logo, attract: typedAttract(form, cover), english: checked(form, "english") };
}
