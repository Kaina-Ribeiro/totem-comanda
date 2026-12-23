import { revalidatePath } from "next/cache";
import { connection } from "next/server";
import Image from "next/image";

import { AttractPreview } from "@/components/admin/attract-preview";
import { FileButton } from "@/components/admin/file-button";
import { ActionForm, SubmitButton } from "@/components/admin/form";
import { FormSkeleton, Streamed } from "@/components/admin/skeleton";
import { Card, Checkbox, Field, inputClass, LoadError, PageHeader, Select } from "@/components/admin/ui";
import { ATTRACT_TEXTS, readAttract } from "@/lib/admin/attract-form";
import { attempt, checked, type FormState, load, text } from "@/lib/admin/form";
import { uploadImageUrl } from "@/lib/admin/media";
import { asOwner } from "@/lib/admin/session";
import { coreApi } from "@/lib/core/client";
import { isServed } from "@/lib/core/served";
import type { components } from "@/lib/core-api";
import { BUNDLED } from "@/lib/kiosk/strings";

/** From `xl` up, the room kept at the right of the store's cards for the totem preview. */
const PREVIEW_ROOM = "xl:pr-[360px]";

type Language = components["schemas"]["LanguageCode"];
type Store = components["schemas"]["StoreConfigurationResponse"];

const CUTOFF = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

/**
 * Store settings (SPEC 6): name, logo, languages, closed message, invoice
 * notice, timezone, business-day cutoff and the kiosk's opening screen. Dine-in only, so no order-type
 * toggles. Fields of the store this form does not show are sent back as read.
 */
async function saveStore(_: FormState, form: FormData): Promise<FormState> {
  "use server";
  const cutoff = text(form, "cutoff");
  if (!CUTOFF.test(cutoff)) return { error: "Use a hora no formato 04:00." };
  if (!text(form, "invoice.pt")) return { error: "Escreva o aviso de nota fiscal em português." };
  const phrases = readAttract(form, null);
  if ("error" in phrases) return phrases;
  return attempt(async () => {
    const current = await asOwner((headers) => coreApi().GET("/v2/admin/store", { headers }));
    const logo =
      (await uploadImageUrl(form, "logo")) ?? (checked(form, "removeLogo") ? null : (current.logo ?? null));
    // A new cover photo has a new address, so no cache on the kiosk keeps the old one.
    // A Core API that does not serve `attract` yet (COM-177) gets no field at all.
    const opening = isServed("attract")
      ? readAttract(
          form,
          (await uploadImageUrl(form, "cover")) ??
            (checked(form, "removeCover") ? null : (current.attract?.image ?? null)),
        )
      : null;
    const languages: Language[] = checked(form, "english") ? ["pt-BR", "en"] : ["pt-BR"];
    const defaultLanguage =
      text(form, "defaultLanguage") === "en" && languages.includes("en") ? "en" : "pt-BR";
    const localized = (name: string) => {
      const en = text(form, `${name}.en`);
      return { "pt-BR": text(form, `${name}.pt`), ...(en ? { en } : {}) };
    };
    // Pace and wait minutes are read only here (they have their own endpoints).
    const { pace: _pace, waitMinutes: _wait, ...kept } = current;
    const body: Store = {
      ...kept,
      locationName: text(form, "name"),
      logo,
      languages,
      defaultLanguage,
      timezone: text(form, "timezone") || current.timezone,
      businessDayCutoff: cutoff,
      closedMessage: { title: localized("closedTitle"), description: localized("closedBody") },
      invoiceNotice: localized("invoice"),
      ...(opening && "attract" in opening ? { attract: opening.attract } : {}),
    };
    await asOwner((headers) => coreApi().PUT("/v2/admin/store", { headers, body }));
    // React resets the form after the action: re-render it with what was saved.
    revalidatePath("/admin", "layout");
    return "Configurações salvas. O totem atualiza em até 45 s.";
  });
}

/** Minutes per pace level (decision 4): what the success screen says about the wait. */
async function saveWaitMinutes(_: FormState, form: FormData): Promise<FormState> {
  "use server";
  const minutes = (name: string) => Number(text(form, name));
  const NORMAL = minutes("waitNormal");
  const BUSY = minutes("waitBusy");
  const valid = (n: number) => Number.isInteger(n) && n >= 1 && n <= 120;
  if (!valid(NORMAL) || !valid(BUSY)) return { error: "Use minutos inteiros de 1 a 120." };
  return attempt(async () => {
    await asOwner((headers) =>
      coreApi().PUT("/v2/admin/pace/wait-minutes", { headers, body: { NORMAL, BUSY } }),
    );
    // The form resets after the action: re-render it (and Início's hints) with the saved minutes.
    revalidatePath("/admin", "layout");
    return "Tempo de espera salvo.";
  });
}

export default function StorePage() {
  return (
    <>
      <PageHeader
        title="Loja"
        description="Nome, logo, idiomas, o dia de funcionamento, a tela de abertura e os avisos do totem."
      />
      {/* The skeleton cannot read CORE_UNSERVED: it takes the preview's room, which is served by default. */}
      <Streamed fallback={<div className={PREVIEW_ROOM}><FormSkeleton cards={1} /></div>}>
        <StoreForm />
      </Streamed>
      <Streamed fallback={null}>
        <WaitTimes />
      </Streamed>
    </>
  );
}

/**
 * The wait times card, left out when the Core API does not serve the pace (COM-177). The
 * variable is read per request, so the page's shell holds neither the card nor its skeleton.
 */
async function WaitTimes() {
  await connection();
  if (!isServed("pace")) return null;
  return (
    <Streamed fallback={<div className={isServed("attract") ? PREVIEW_ROOM : ""}><FormSkeleton cards={1} fields={3} /></div>}>
      <WaitTimesForm />
    </Streamed>
  );
}

/** "Tempo de espera" per pace level; the kitchen and Início pick the level. */
async function WaitTimesForm() {
  const loaded = await load(() => asOwner((headers) => coreApi().GET("/v2/admin/pace", { headers })));
  if ("error" in loaded) return <LoadError message={loaded.error} />;
  const { waitMinutes } = loaded.data;
  return (
    // As wide as the store's cards above, which leave room for the preview.
    <ActionForm action={saveWaitMinutes} className={`flex flex-col gap-4 ${isServed("attract") ? PREVIEW_ROOM : ""}`}>
      <Card className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-1 sm:col-span-2">
          <h2 className="text-lg font-bold tracking-[-0.01em]">Tempo de espera</h2>
          <p className="text-sm text-muted">
            O que a tela de sucesso do totem diz ao cliente. A cozinha escolhe o ritmo; no
            Pausado, o totem não vende.
          </p>
        </div>
        <Field label="Normal (minutos)">
          <input
            name="waitNormal"
            type="number"
            min={1}
            max={120}
            required
            defaultValue={waitMinutes.NORMAL}
            className={inputClass}
          />
        </Field>
        <Field label="Movimentado (minutos)">
          <input
            name="waitBusy"
            type="number"
            min={1}
            max={120}
            required
            defaultValue={waitMinutes.BUSY}
            className={inputClass}
          />
        </Field>
      </Card>
      <div>
        <SubmitButton>Salvar tempo de espera</SubmitButton>
      </div>
    </ActionForm>
  );
}

async function StoreForm() {
  const loaded = await load(() =>
    asOwner((headers) => coreApi().GET("/v2/admin/store", { headers })),
  );
  if ("error" in loaded) return <LoadError message={loaded.error} />;
  const r = loaded.data;
  const opening = isServed("attract");
  return (
    <ActionForm action={saveStore} className={`relative flex flex-col gap-6 ${opening ? PREVIEW_ROOM : ""}`}>
      <Card className="grid gap-5 sm:grid-cols-2">
        <Field label="Nome da loja">
          <input name="name" defaultValue={r.locationName} required className={inputClass} />
        </Field>
        <Field label="Logo" hint="PNG ou JPEG. Sem logo, o totem mostra o nome.">
          <div className="flex items-center gap-3">
            {r.logo && (
              <span className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-ground">
                <Image src={r.logo} alt="" fill sizes="48px" className="object-contain" />
              </span>
            )}
            <FileButton name="logo" label={r.logo ? "Trocar logo" : "Enviar logo"} />
          </div>
          {r.logo && <Checkbox name="removeLogo" label="Tirar o logo" />}
        </Field>
        <Field label="Fuso horário">
          <input name="timezone" defaultValue={r.timezone} className={inputClass} />
        </Field>
        <Field
          label="O dia começa às"
          hint="Antes dessa hora, o pedido conta no dia anterior: número e relatório."
        >
          <input
            name="cutoff"
            type="time"
            required
            defaultValue={r.businessDayCutoff}
            className={inputClass}
          />
        </Field>
      </Card>

      <Card className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-3">
          <span className="text-sm font-semibold text-muted">Idiomas do totem</span>
          <Checkbox
            name="english"
            label="Oferecer inglês"
            defaultChecked={r.languages.includes("en")}
          />
        </div>
        <Field label="Idioma padrão">
          <Select name="defaultLanguage" defaultValue={r.defaultLanguage}>
            <option value="pt-BR">Português</option>
            <option value="en">English</option>
          </Select>
        </Field>
      </Card>

      {opening && (
        <>
          <AttractCard attract={r.attract ?? null} />
          {/* Under its card on a phone; from `xl` up, beside the whole form, following the scroll. */}
          <div className="xl:absolute xl:inset-y-0 xl:right-0">
            <div className="xl:sticky xl:top-4">
              <AttractPreview
                saved={{
                  brand: r.locationName,
                  logo: r.logo ?? null,
                  attract: r.attract ?? null,
                  english: r.languages.includes("en"),
                }}
              />
            </div>
          </div>
        </>
      )}

      <Card className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-1 sm:col-span-2">
          <h2 className="text-lg font-bold tracking-[-0.01em]">Aviso de nota fiscal</h2>
          <p className="text-sm text-muted">
            Aparece na tela do número do pedido. O totem não emite nota fiscal no piloto.
          </p>
        </div>
        <Field label="Aviso (PT)">
          <textarea
            name="invoice.pt"
            defaultValue={r.invoiceNotice["pt-BR"]}
            required
            rows={2}
            className={`${inputClass} h-auto py-2`}
          />
        </Field>
        <Field label="Aviso (EN)">
          <textarea
            name="invoice.en"
            defaultValue={r.invoiceNotice.en}
            rows={2}
            className={`${inputClass} h-auto py-2`}
          />
        </Field>
      </Card>

      <Card className="grid gap-5 sm:grid-cols-2">
        <h2 className="text-lg font-bold tracking-[-0.01em] sm:col-span-2">Mensagem de fechado</h2>
        <Field label="Título (PT)">
          <input
            name="closedTitle.pt"
            defaultValue={r.closedMessage.title["pt-BR"]}
            required
            className={inputClass}
          />
        </Field>
        <Field label="Título (EN)">
          <input
            name="closedTitle.en"
            defaultValue={r.closedMessage.title.en}
            className={inputClass}
          />
        </Field>
        <Field label="Texto (PT)">
          <textarea
            name="closedBody.pt"
            defaultValue={r.closedMessage.description["pt-BR"]}
            required
            rows={2}
            className={`${inputClass} h-auto py-2`}
          />
        </Field>
        <Field label="Texto (EN)">
          <textarea
            name="closedBody.en"
            defaultValue={r.closedMessage.description.en}
            rows={2}
            className={`${inputClass} h-auto py-2`}
          />
        </Field>
      </Card>

      <div>
        <SubmitButton>Salvar configurações</SubmitButton>
      </div>
    </ActionForm>
  );
}

/**
 * "Tela de abertura" (Bruno, 07/12/2026): the kiosk's first screen. The cover
 * photo and three phrases in PT and EN; an empty field shows the kiosk's own
 * text, which is the field's placeholder. "Voltar ao padrão" clears them all.
 */
const HINTS = {
  tagline: "Fica embaixo do nome da loja, no alto.",
  title: "O texto grande. Enter quebra a linha no totem.",
  body: undefined,
} as const;

function AttractCard({ attract }: { attract: Store["attract"] | null }) {
  const own = { pt: BUNDLED["pt-BR"], en: BUNDLED.en };
  const ownKey = { tagline: "attract.brandTagline", title: "attract.title", body: "attract.body" } as const;
  return (
    <Card className="grid gap-5 sm:grid-cols-2">
      <div className="flex flex-col gap-1 sm:col-span-2">
        <h2 className="text-lg font-bold tracking-[-0.01em]">Tela de abertura</h2>
        <p className="text-sm text-muted">
          A primeira tela do totem, antes do cliente tocar. Campo vazio usa o texto padrão, que
          aparece apagado dentro dele. O totem atualiza em até 45 s.
        </p>
      </div>
      <Field
        label="Foto da capa"
        hint="Em pé, 1080 × 1920. JPEG, PNG ou WebP. Sem foto, o totem usa a foto padrão."
      >
        <div className="flex items-center gap-3">
          {attract?.image && (
            <span className="relative h-24 w-[54px] shrink-0 overflow-hidden rounded-lg bg-ground">
              <Image src={attract.image} alt="" fill sizes="54px" className="object-cover" />
            </span>
          )}
          <FileButton name="cover" label={attract?.image ? "Trocar foto" : "Enviar foto"} />
        </div>
        {attract?.image && <Checkbox name="removeCover" label="Tirar a foto" />}
      </Field>
      <div className="flex flex-col justify-end gap-3">
        <Checkbox name="attractReset" label="Voltar ao padrão (foto e textos do totem)" />
      </div>
      {ATTRACT_TEXTS.map(({ key, field }) => {
        const label = { tagline: "Subtítulo", title: "Título", body: "Frase abaixo do título" }[key];
        const rows = key === "tagline" ? 1 : 2;
        return ["pt", "en"].map((lang) => (
          <Field
            key={`${field}.${lang}`}
            label={`${label} (${lang.toUpperCase()})`}
            hint={lang === "pt" ? HINTS[key] : undefined}
          >
            <textarea
              name={`${field}.${lang}`}
              defaultValue={(lang === "pt" ? attract?.[key]?.["pt-BR"] : attract?.[key]?.en) ?? ""}
              placeholder={own[lang as "pt" | "en"][ownKey[key]]}
              rows={rows}
              className={`${inputClass} h-auto py-2`}
            />
          </Field>
        ));
      })}
    </Card>
  );
}
