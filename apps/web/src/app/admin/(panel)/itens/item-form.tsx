import { redirect } from "next/navigation";
import { useId } from "react";

import { refreshAdmin } from "@/app/admin/(panel)/catalogue-actions";
import {
  AllergenFields,
  CheckList,
  type Choice,
  DeleteButton,
  ImageField,
  OptionRows,
  TextsFields,
} from "@/components/admin/catalogue-fields";
import { FieldError } from "@/components/admin/field";
import { ActionForm, SubmitButton } from "@/components/admin/form";
import { FormTabs } from "@/components/admin/form-tabs";
import { LinkList } from "@/components/admin/link-list";
import { Picker } from "@/components/admin/picker";
import { Card, Checkbox, Field, inputClass, Switch } from "@/components/admin/ui";
import {
  attemptCatalogue,
  byId,
  type Catalogue,
  imageOf,
  loadCatalogue,
  nextComboId,
  optionIds,
  optionsPart,
  putItem,
  sectionsPart,
} from "@/lib/admin/catalogue";
import { type AdminItem, type Environment, type Item, readItem, readOptionRows } from "@/lib/admin/catalogue-form";
import { type FormState, saveBoth, text } from "@/lib/admin/form";
import { openableGroups } from "@/lib/admin/group-options";
import { sectionChanges, sectionIdsOf } from "@/lib/admin/item-sections";
import { groupRow } from "@/lib/admin/list-rows";
import { uploadImage } from "@/lib/admin/media";

const reais = (value: number | null | undefined) => (value == null ? "" : value.toFixed(2).replace(".", ","));

async function saveItem(_: FormState, form: FormData): Promise<FormState> {
  "use server";
  const itemId = text(form, "itemId");
  let createdId: string | null = null;
  const state = await attemptCatalogue(async () => {
    const catalogue = await loadCatalogue();
    const items = byId(catalogue.items);
    const current = itemId ? (items.get(itemId) ?? null) : null;
    if (itemId && !current) return { error: "Esse item não existe mais. Recarregue a página." };
    const uploaded = await uploadImage(form, "imageFile");
    if (uploaded) form.set("image", uploaded);
    const item = readItem(form, current, { nextComboId: nextComboId(catalogue.items) });
    const sized = item.type === "SIZED_ITEM" && form.has("sizes");
    let options: Item[] = [];
    if (sized) {
      const { links: sizes, options: rows } = readOptionRows(form, "opt", items);
      options = rows;
      const images = item.links.filter((l) => l.type === "IMAGE");
      // The groups are kept from the saved item (COM-192); its old sizes are replaced.
      item.links = [...images, ...sizes, ...item.links.filter((l) => l.type !== "IMAGE" && l.type !== "ITEM")];
    }
    // Categories first, undone if the item fails (COM-188). Sizes are items too:
    // saved first and put back if the sized item fails (COM-129).
    const categories =
      current && form.has("categories")
        ? sectionsPart(sectionChanges(catalogue.sections, item, new Set(form.getAll("sectionIds").map(String))))
        : null;
    await saveBoth(categories, {
      label: "o item",
      save: () => saveBoth(sized ? optionsPart(options, items) : null, { label: "o item", save: () => putItem(item) }),
    });
    await refreshAdmin();
    if (!current) createdId = item.id;
    return "Item salvo. Aparece no totem na próxima jornada.";
  }, itemId ? {} : { creating: { type: text(form, "type"), name: text(form, "name.pt") } });
  // A new item goes to its page, where it gets groups, sizes, allergens and a category.
  if (createdId) redirect(`/admin/itens/${encodeURIComponent(createdId)}?novo=1`);
  return state;
}

/**
 * None for an option in no category whose choice is nothing but the default (or
 * absent): it is never a line of its own. Any other environment it still lists
 * keeps the card, or nobody could untick it and that environment could not be deleted.
 */
function offeredEnvironments(environments: Environment[], item: AdminItem, isOption: boolean, categories: string[]) {
  const onlyDefault = (item.environmentIds ?? []).every((id) => environments.some((e) => e.id === id && e.isDefault));
  return isOption && categories.length === 0 && onlyDefault ? [] : environments;
}

/**
 * The environments whose tickets carry this product (contract 2.6.0); without a
 * saved choice, the default one. Nothing to offer, no card: `environmentCard`
 * tells `readItem` it was shown.
 */
function EnvironmentsCard({ environments, selected }: { environments: Environment[]; selected?: string[] | null }) {
  const id = useId();
  if (!environments.length) return null;
  const ticked = selected ?? environments.filter((e) => e.isDefault).map((e) => e.id);
  return (
    <Card className="flex flex-col gap-4">
      <input type="hidden" name="environmentCard" value="on" />
      <div>
        <h2 id={`${id}title`} className="text-lg font-bold tracking-[-0.01em]">
          Ambientes
        </h2>
        <p id={`${id}hint`} className="text-sm text-muted">
          Só a equipe vê: define em quais comandas o produto sai.
        </p>
      </div>
      <div role="group" aria-labelledby={`${id}title`} aria-describedby={`${id}hint ${id}error`}>
        <CheckList name="environmentIds" choices={environments.map((e) => ({ value: e.id, label: e.name }))} selected={ticked} />
      </div>
      {/* The only refusal this list can get: none ticked. */}
      <FieldError id={`${id}error`} name="environmentIds" message="Marque pelo menos um ambiente." />
    </Card>
  );
}

/** Create: the kind of item, its name and price (and a combo's parts). The rest is on its page. */
export function NewItemForm({ catalogue }: { catalogue: Catalogue }) {
  const comboParts = [
    ...catalogue.groups.filter((g) => g.type === "COMBO_MAIN"),
    ...catalogue.groups.filter((g) => g.type === "COMBO_SIDE"),
  ].map((g) => ({
    value: `${g.type}:${g.id}`,
    label: `${g.type === "COMBO_MAIN" ? "Principal" : "Acompanhamento"} · ${g.name}`,
  }));
  return (
    <ActionForm action={saveItem} className="flex flex-col gap-6">
      <input type="hidden" name="itemId" value="" />
      <input type="hidden" name="available" value="on" />
      <Card className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold text-muted">Tipo</legend>
          {(
            [
              ["ITEM", "Item", "Um produto ou uma opção de grupo (ex.: pão de queijo, queijo extra)."],
              ["SIZED_ITEM", "Com tamanhos", "O preço vem de cada tamanho (ex.: café P, M, G)."],
              ["COMBO_MEAL", "Combo", "Um principal e acompanhamentos, a um preço."],
            ] as const
          ).map(([value, label, hint], i) => (
            <label key={value} className="flex items-start gap-3 rounded-[10px] border border-line p-3">
              <input type="radio" name="type" value={value} defaultChecked={i === 0} className="mt-0.5 size-5 accent-[#4e3426]" />
              <span className="flex flex-col">
                <span className="font-semibold">{label}</span>
                <span className="text-xs text-muted">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <TextsFields entity={null} />
        <Field label="Preço (R$)" hint="Itens com tamanhos ignoram este preço.">
          <input name="price" inputMode="decimal" placeholder="9,50" className={inputClass} />
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold text-muted">Partes do combo (só para combo)</legend>
          {comboParts.length ? (
            <CheckList name="links.add" choices={comboParts} selected={[]} columns="sm:grid-cols-2" />
          ) : (
            <p className="text-sm text-muted">
              Crie antes um grupo “Principal do combo” e um “Acompanhamento do combo” em Grupos de opções.
            </p>
          )}
        </fieldset>
      </Card>
      <EnvironmentsCard environments={catalogue.environments} />
      <div>
        <SubmitButton pendingLabel="Criando…">Criar item</SubmitButton>
      </div>
    </ActionForm>
  );
}

const sortByName = (choices: Choice[]) => choices.sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));

/**
 * Edit every part of a product, option, size, sized item or combo (SPEC 6), in
 * tabs (COM-192): Básico, Foto, Selos, Mais. One form and one save bar; the
 * groups list saves at once. `takeOut` (the Core API serves take-out, contract
 * 2.3.0) shows the take-out price of a product, a combo and each size; an
 * option has none.
 */
export function ItemForm({ item, catalogue, takeOut = false }: { item: AdminItem; catalogue: Catalogue; takeOut?: boolean }) {
  const items = byId(catalogue.items);
  const isOption = optionIds(catalogue).has(item.id);
  const takeOutField = takeOut && !isOption && (item.type === "ITEM" || item.type === "COMBO_MEAL");
  const sizes = item.type === "SIZED_ITEM" ? item.links.filter((l) => l.type === "ITEM").map((l) => items.get(l.id)).filter((i): i is Item => i?.type === "ITEM") : [];
  const groupLinks = item.links.filter((l) => l.type !== "IMAGE" && !(item.type === "SIZED_ITEM" && l.type === "ITEM"));
  const groupChoices =
    item.type === "COMBO_MEAL"
      ? catalogue.groups
          .filter((g) => g.type === "COMBO_MAIN" || g.type === "COMBO_SIDE")
          .map((g) => ({ value: `${g.type}:${g.id}`, label: `${g.type === "COMBO_MAIN" ? "Principal" : "Acompanhamento"} · ${g.name}` }))
      : [
          ...sortByName(catalogue.groups.filter((g) => g.type === "MODIFIERS").map((g) => ({ value: `MODIFIERS:${g.id}`, label: g.name }))),
          ...(item.type === "ITEM"
            ? catalogue.swapSells.map((s) => ({ value: `SWAP_SELL:${s.id}`, label: `Oferta de troca · ${s.name}` }))
            : []),
        ];
  const options = optionIds(catalogue);
  const productChoices = sortByName(
    catalogue.items
      .filter((i) => i.id !== item.id && !(i.type === "ITEM" && options.has(i.id)))
      .map((i) => ({ value: i.id, label: i.name })),
  );
  const optionItem = item as Item;
  const sectionChoices = sortByName(catalogue.sections.map((s) => ({ value: s.id, label: s.name })));
  const currentSections = sectionIdsOf(catalogue.sections, item);
  const combo = item.type === "COMBO_MEAL";

  const basic = (
    <>
      <Card className="flex flex-col gap-4">
        <h2 className="text-lg font-bold tracking-[-0.01em]">Textos</h2>
        <TextsFields entity={item} description />
      </Card>

      <Card className="flex flex-col gap-4">
        <h2 className="text-lg font-bold tracking-[-0.01em]">Preço e venda</h2>
        {item.type !== "SIZED_ITEM" && (
          <div className={`grid gap-4 ${takeOutField ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
            <Field label="Preço (R$)" name="price" hint={isOption ? "Numa opção, quanto ela soma. 0 = grátis." : undefined}>
              <input name="price" defaultValue={reais(item.price)} required inputMode="decimal" placeholder="9,50" className={inputClass} />
            </Field>
            <Field label="Preço para comer aqui (R$)" name="dineInPrice" hint="Vazio usa o preço.">
              <input name="dineInPrice" defaultValue={reais(item.dineInPriceOverride)} inputMode="decimal" className={inputClass} />
            </Field>
            {takeOutField && (
              <Field label="Preço para levar (R$)" name="takeOutPrice" hint="Vazio usa o preço.">
                <input name="takeOutPrice" defaultValue={reais(item.takeOutPriceOverride)} inputMode="decimal" className={inputClass} />
              </Field>
            )}
          </div>
        )}
        <Switch name="available" label="Disponível" defaultChecked={item.available} />
      </Card>

      <Card className="flex flex-col gap-4">
        <input type="hidden" name="categories" value="on" />
        <div>
          <h2 className="text-lg font-bold tracking-[-0.01em]">Categorias</h2>
          <p className="text-sm text-muted">Onde o item aparece no totem. Entra no fim da categoria; a ordem muda lá.</p>
        </div>
        <Picker
          key={currentSections.join("|")}
          label="Categorias do item"
          name="sectionIds"
          choices={sectionChoices}
          selected={currentSections}
          placeholder="Buscar categoria…"
          emptyText="Já está em todas as categorias."
          createHref="/admin/categorias/nova"
          createLabel="Criar categoria"
        />
        {!isOption && currentSections.length === 0 && <p className="text-sm font-semibold text-danger">Fora do cardápio: o totem não mostra este item.</p>}
      </Card>

      <EnvironmentsCard
        environments={offeredEnvironments(catalogue.environments, item, isOption, currentSections)}
        selected={item.environmentIds}
      />

      {item.type === "SIZED_ITEM" && (
        <Card className="flex flex-col gap-4">
          <input type="hidden" name="sizes" value="on" />
          <div>
            <h2 className="text-lg font-bold tracking-[-0.01em]">Tamanhos</h2>
            <p className="text-sm text-muted">O totem pede o tamanho primeiro; o preço de cada um é o preço do item.</p>
            <p className="text-sm text-muted">
              Adicional com preço diferente em cada tamanho: crie um grupo para cada tamanho e escolha-o na linha do
              tamanho. Um grupo em Grupos de opções vale para todos os tamanhos, com o mesmo preço.
            </p>
          </div>
          <OptionRows options={sizes} groups={openableGroups(catalogue.groups, catalogue.items)} mode="sizes" takeOut={takeOut} />
        </Card>
      )}

      <Card className="flex flex-col gap-4">
        <h2 className="text-lg font-bold tracking-[-0.01em]">{combo ? "Partes do combo" : "Grupos de opções"}</h2>
        <LinkList
          target={{ kind: "item", id: item.id }}
          text={{
            label: combo ? `Partes de ${item.name}` : `Grupos de ${item.name}`,
            title: combo
              ? "Um principal e pelo menos um acompanhamento, na ordem do totem"
              : "Na ordem do totem; uma oferta de troca aparece depois de adicionar",
            empty: combo ? "Sem partes: um combo precisa delas." : "Sem opções: o item vai direto para a sacola.",
            from: "do item",
            pick: {
              label: combo ? "Adicionar parte" : "Adicionar grupo ou oferta",
              placeholder: combo ? "Adicionar parte…" : "Adicionar grupo ou oferta…",
              emptyText: "Todos já estão aqui.",
              createHref: "/admin/grupos",
              createLabel: "Criar grupo",
            },
          }}
          rows={groupLinks.map((l) => groupRow(catalogue, l))}
          choices={groupChoices}
        />
      </Card>
    </>
  );

  const photo = (
    <Card>
      <ImageField current={imageOf(item.links)} images={catalogue.images} />
    </Card>
  );

  const badges = (
    <Card className="flex flex-col gap-5">
      <h2 className="text-lg font-bold tracking-[-0.01em]">Selos e sugestões</h2>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold text-muted">Selos</legend>
        {catalogue.badges.length ? (
          <CheckList name="badgeIds" choices={catalogue.badges.map((b) => ({ value: b.id, label: b.name }))} selected={item.badgeIds ?? []} />
        ) : (
          <p className="text-sm text-muted">Nenhum selo criado.</p>
        )}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold text-muted">Sugerir depois de adicionar (“Que tal…?”)</legend>
        <Picker
          key={(item.crossSellIds ?? []).join("|")}
          label="Sugerir depois de adicionar"
          name="crossSellIds"
          choices={productChoices}
          selected={item.crossSellIds ?? []}
          placeholder="Buscar produto…"
          emptyText="Nenhum outro produto para sugerir."
        />
      </fieldset>
    </Card>
  );

  const more = (
    <>
      <Card className="flex flex-col gap-4">
        <h2 className="text-lg font-bold tracking-[-0.01em]">Cozinha e venda</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome na cozinha" hint="Curto, para o pedido. Vazio usa o nome.">
            <input name="internalName" defaultValue={item.internalName ?? ""} className={inputClass} />
          </Field>
          <Field label="Código (PLU)">
            <input name="plu" defaultValue={item.plu ?? ""} className={inputClass} />
          </Field>
          <Field label="Calorias" hint="Ex.: 320 kcal">
            <input name="calories" defaultValue={item.calories ?? ""} className={inputClass} />
          </Field>
          <Field label="Idade mínima" name="ageRestriction" hint="Vazio = livre.">
            <input name="ageRestriction" defaultValue={item.ageRestriction ?? ""} inputMode="numeric" className={inputClass} />
          </Field>
        </div>
        <Checkbox name="alcoholic" label="Bebida alcoólica" defaultChecked={item.alcoholic ?? false} />
      </Card>

      <Card className="flex flex-col gap-4">
        <h2 className="text-lg font-bold tracking-[-0.01em]">Alergênicos</h2>
        <AllergenFields allergens={item.allergens} traces={item.allergenTraces} declared={item.allergensDeclared} />
      </Card>

      {item.type === "ITEM" && (
        <details open={isOption} className="rounded-[14px] border border-line bg-surface px-5 py-[18px]">
          <summary className="cursor-pointer text-lg font-bold tracking-[-0.01em]">Quando é opção de um grupo</summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Field label="Começa com" name="defaultQuantity" hint="1 = já vem marcado (ingredientes).">
              <input name="defaultQuantity" defaultValue={optionItem.defaultQuantity ?? ""} inputMode="numeric" placeholder="0" className={inputClass} />
            </Field>
            <Field label="Mínimo desta opção" name="minChoices">
              <input name="minChoices" defaultValue={optionItem.minChoices ?? ""} inputMode="numeric" placeholder="0" className={inputClass} />
            </Field>
            <Field label="Máximo desta opção" name="maxChoices">
              <input name="maxChoices" defaultValue={optionItem.maxChoices ?? ""} inputMode="numeric" placeholder="1" className={inputClass} />
            </Field>
          </div>
        </details>
      )}
    </>
  );

  return (
    <>
      <ActionForm action={saveItem} saveBar="Salvar item" className="flex flex-col gap-6">
        <input type="hidden" name="itemId" value={item.id} />
        <FormTabs
          label="Partes do item"
          tabs={[
            { id: "basico", label: "Básico", content: basic },
            { id: "foto", label: "Foto", content: photo },
            { id: "selos", label: "Selos", content: badges },
            { id: "mais", label: "Mais", content: more },
          ]}
        />
      </ActionForm>

      <DeleteButton kind="item" id={item.id} name={item.name} label="Apagar item" then="/admin/itens" />
    </>
  );
}
