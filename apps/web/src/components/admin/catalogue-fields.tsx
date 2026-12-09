import { ANVISA_ALLERGENS, type Allergen, OTHER_ALLERGENS } from "@/lib/admin/allergens";
import { DAYS, type Hours } from "@/lib/admin/catalogue-form";

import { Field } from "./field";
import { type Picture, PhotoField } from "./photo-field";
import { Checkbox, inputClass } from "./ui";

// Fields shared by the v2 menu editor (COM-147): every field posts with its
// form and is read by lib/admin/catalogue-form. The photo and the delete
// button are client components (COM-187).

export { TYPE_LABEL } from "@/lib/admin/catalogue-form";

type Texts = {
  name?: string;
  description?: string | null;
  translations?: { en?: { name?: string; description?: string } };
};

/** Name and (optionally) description, PT and EN. */
export function TextsFields({
  entity,
  description = false,
  namePlaceholder,
}: {
  entity: Texts | null;
  description?: boolean;
  namePlaceholder?: string;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Nome (PT)" name="name.pt">
        <input
          name="name.pt"
          defaultValue={entity?.name}
          required
          placeholder={namePlaceholder}
          className={inputClass}
        />
      </Field>
      <Field label="Nome (EN)" name="name.en">
        <input name="name.en" defaultValue={entity?.translations?.en?.name} className={inputClass} />
      </Field>
      {description && (
        <>
          <Field label="Descrição (PT)" name="description.pt">
            <textarea
              name="description.pt"
              defaultValue={entity?.description ?? ""}
              rows={2}
              className={`${inputClass} h-auto py-2`}
            />
          </Field>
          <Field label="Descrição (EN)" name="description.en">
            <textarea
              name="description.en"
              defaultValue={entity?.translations?.en?.description}
              rows={2}
              className={`${inputClass} h-auto py-2`}
            />
          </Field>
        </>
      )}
    </div>
  );
}

export type Choice = { value: string; label: string };

/** One window per day; `toggle` adds "só em certos horários" (`hours.on`) for sections. */
export function HoursFields({
  hours,
  toggle = false,
  legend,
}: {
  hours: Hours[];
  toggle?: boolean;
  legend: string;
}) {
  // One window per day in this editor; the contract allows more.
  const byDay = new Map(hours.map((h) => [h.dayOfWeek, h]));
  const days = (
    <div className="flex flex-col gap-2">
      {DAYS.map(([day, label]) => {
        const w = byDay.get(day);
        return (
          <div
            key={day}
            className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[7rem_minmax(0,1fr)_minmax(0,1fr)] sm:gap-3"
          >
            <div className="col-span-2 sm:col-span-1">
              <Checkbox name={`${day}.open`} label={label} defaultChecked={!!w} />
            </div>
            <input
              name={`${day}.start`}
              type="time"
              defaultValue={w?.open.slice(0, 5) ?? "06:00"}
              aria-label={`${label}, abre`}
              className={`${inputClass} min-w-0`}
            />
            <input
              name={`${day}.end`}
              type="time"
              defaultValue={w?.close.slice(0, 5) ?? "11:00"}
              aria-label={`${label}, fecha`}
              className={`${inputClass} min-w-0`}
            />
          </div>
        );
      })}
    </div>
  );
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold text-muted">{legend}</legend>
      {toggle ? (
        <>
          <Checkbox name="hours.on" label="Só em certos horários" defaultChecked={hours.length > 0} />
          {days}
        </>
      ) : (
        days
      )}
    </fieldset>
  );
}

export type { Picture } from "./photo-field";

/** The picture: upload, pick one already sent, or none (COM-187: `PhotoField`). */
export function ImageField({ current, images }: { current: string | null; images: Picture[] }) {
  return <PhotoField current={current} images={images} />;
}

/** Checkboxes posting `name` once per ticked value. */
export function CheckList({
  name,
  choices,
  selected,
  columns = "grid-cols-2 sm:grid-cols-3",
}: {
  name: string;
  choices: Choice[];
  selected: readonly string[];
  columns?: string;
}) {
  const on = new Set(selected);
  return (
    <div className={`grid gap-x-4 gap-y-2 ${columns}`}>
      {choices.map((c) => (
        <label key={c.value} className="flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            name={name}
            value={c.value}
            defaultChecked={on.has(c.value)}
            className="size-5 shrink-0 accent-[#4e3426]"
          />
          <span className="min-w-0">{c.label}</span>
        </label>
      ))}
    </div>
  );
}

const toChoices = (list: Array<[Allergen, string]>): Choice[] => list.map(([value, label]) => ({ value, label }));

/** Allergens (SPEC 6): declared or not, "contém" and "pode conter", ANVISA groups first. */
export function AllergenFields({
  allergens = [],
  traces = [],
  declared = false,
}: {
  allergens?: readonly Allergen[];
  traces?: readonly Allergen[];
  declared?: boolean;
}) {
  const otherPicked = [...allergens, ...traces].some((a) => OTHER_ALLERGENS.some(([v]) => v === a));
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <Checkbox name="allergensDeclared" label="Alergênicos informados" defaultChecked={declared} />
        <span className="text-xs text-muted">
          Desligado, o totem mostra “não informado”: uma lista vazia nunca quer dizer “sem alergênicos”.
        </span>
      </div>
      {(
        [
          ["allergens", "Contém", allergens],
          ["traces", "Pode conter", traces],
        ] as const
      ).map(([name, title, selected]) => (
        <fieldset key={name} className="flex min-w-0 flex-col gap-3">
          <legend className="mb-2 text-sm font-semibold text-muted">{title}</legend>
          <CheckList name={name} choices={toChoices(ANVISA_ALLERGENS)} selected={selected} />
          <details open={otherPicked} className="group">
            <summary className="cursor-pointer text-sm font-bold text-detail-text">
              Outros (gergelim, vegano, picância…)
            </summary>
            <div className="pt-3">
              <CheckList name={name} choices={toChoices(OTHER_ALLERGENS)} selected={selected} />
            </div>
          </details>
        </fieldset>
      ))}
    </div>
  );
}

export { DeleteButton } from "./delete-button";

export { OptionRows } from "./option-rows";
