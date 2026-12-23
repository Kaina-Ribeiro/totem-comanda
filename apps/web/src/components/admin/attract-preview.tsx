"use client";

import { type RefObject, useEffect, useRef, useState } from "react";

import { AttractLanguagePill } from "@/components/kiosk/attract-language-pill";
import { AttractScreen } from "@/components/kiosk/attract-screen";
import { kioskFonts } from "@/components/kiosk/fonts";
import { type Opening, openingAsTyped, type PickedFiles } from "@/lib/admin/attract-form";
import { BUNDLED, type Language } from "@/lib/kiosk/strings";

const LANGUAGES: { code: Language; label: string }[] = [
  { code: "pt-BR", label: "Português" },
  { code: "en", label: "English" },
];

/**
 * Loja's preview of the kiosk's opening screen (design 2026-12-11-kiosk-adjustments
 * 5.1): the kiosk's own `AttractScreen`, 1080x1920 scaled down, drawn from what the
 * surrounding form holds, before saving. `saved` is the store as read.
 */
export function AttractPreview({ saved }: { saved: Opening }) {
  const anchor = useRef<HTMLDivElement>(null);
  const typed = useTypedForm(anchor);
  const [language, setLanguage] = useState<Language>("pt-BR");
  const { brand, logo, attract, english } = typed ? openingAsTyped(typed.form, typed.picked, saved) : saved;

  return (
    <div ref={anchor} className="flex flex-col items-start gap-2.5">
      <h2 className="text-lg font-bold tracking-[-0.01em]">Prévia do totem</h2>
      <div role="group" aria-label="Idioma da prévia" className="inline-flex rounded-full bg-tabs p-[3px]">
        {LANGUAGES.map(({ code, label }) => (
          <button
            key={code}
            type="button"
            aria-pressed={language === code}
            onClick={() => setLanguage(code)}
            className="rounded-full px-3.5 py-1.5 text-[13px] font-bold text-muted aria-pressed:bg-surface aria-pressed:text-ink"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="h-[480px] w-[270px] overflow-hidden rounded-[14px] shadow-[0_2px_12px_rgba(0,0,0,0.25)] sm:h-[576px] sm:w-[324px]">
        {/* A picture of the totem: nothing in it can be tapped or read out. */}
        <div
          inert
          data-testid="attract-preview-screen"
          className={`kiosk-theme ${kioskFonts} relative flex h-[1920px] w-[1080px] origin-top-left scale-[0.25] flex-col text-base leading-normal font-normal tracking-normal normal-nums sm:scale-[0.3]`}
        >
          <AttractScreen embedded brand={brand} logo={logo} attract={attract ?? undefined} language={language} />
          {english && <AttractLanguagePill label={BUNDLED[language]["language.button"]} />}
        </div>
      </div>
      <p className="max-w-[324px] text-xs text-muted">
        O mesmo desenho do totem, reduzido. Mostra o que está nos campos, antes de salvar.
      </p>
    </div>
  );
}

/**
 * The fields of the form around `anchor`, re-read on every edit and reset, with an
 * address for each picked file. Null until the form is first read.
 */
function useTypedForm(anchor: RefObject<HTMLElement | null>) {
  const [typed, setTyped] = useState<{ form: FormData; picked: PickedFiles } | null>(null);

  useEffect(() => {
    const form = anchor.current?.closest("form");
    if (!form) return;
    const addresses = new Map<File, string>();
    const addressOf = (name: string) => {
      const file = form.querySelector<HTMLInputElement>(`input[type="file"][name="${name}"]`)?.files?.[0];
      if (!file) return null;
      const address = addresses.get(file) ?? URL.createObjectURL(file);
      addresses.set(file, address);
      return address;
    };
    const read = () =>
      setTyped({ form: new FormData(form), picked: { logo: addressOf("logo"), cover: addressOf("cover") } });
    let pending: ReturnType<typeof setTimeout>;
    // Deferred: a reset is announced before the fields are back to their defaults.
    const readSoon = () => {
      clearTimeout(pending);
      pending = setTimeout(read);
    };
    form.addEventListener("input", read);
    form.addEventListener("change", read);
    form.addEventListener("reset", readSoon);
    // A page shown again (cacheComponents keeps it) still holds what was typed.
    readSoon();
    return () => {
      clearTimeout(pending);
      form.removeEventListener("input", read);
      form.removeEventListener("change", read);
      form.removeEventListener("reset", readSoon);
      addresses.forEach((address) => URL.revokeObjectURL(address));
    };
  }, [anchor]);

  return typed;
}
