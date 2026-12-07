import { refreshAdmin } from "@/app/admin/(panel)/catalogue-actions";
import {
  type Choice,
  DeleteButton,
  HoursFields,
  ImageField,
  TextsFields,
  TYPE_LABEL,
} from "@/components/admin/catalogue-fields";
import { type ContentRow, SectionContents } from "@/components/admin/section-contents";
import { ActionForm, SubmitButton } from "@/components/admin/form";
import { ScrollHere } from "@/components/admin/scroll-here";
import { FormSkeleton, Streamed } from "@/components/admin/skeleton";
import { Badge, Card, LoadError, PageHeader, Switch } from "@/components/admin/ui";
import {
  attemptCatalogue,
  type Catalogue,
  imageOf,
  loadCatalogue,
  optionIds,
  parentsOf,
  putSection,
} from "@/lib/admin/catalogue";
import { type Link, readSection, type Section } from "@/lib/admin/catalogue-form";
import { type FormState, load, text } from "@/lib/admin/form";
import { uploadImage } from "@/lib/admin/media";
import { asOwner } from "@/lib/admin/session";
import { coreApi } from "@/lib/core/client";
import { formatMoney } from "@/lib/format/money";

async function saveSection(_: FormState, form: FormData): Promise<FormState> {
  "use server";
  const sectionId = text(form, "sectionId");
  return attemptCatalogue(async () => {
    const sections = await asOwner((headers) => coreApi().GET("/v2/admin/sections", { headers }));
    const current = sectionId ? (sections.find((s) => s.id === sectionId) ?? null) : null;
    const uploaded = await uploadImage(form, "imageFile");
    if (uploaded) form.set("image", uploaded);
    await putSection(readSection(form, current));
    await refreshAdmin();
    return current ? "Categoria salva. Aparece no totem na próxima jornada." : "Categoria criada. Coloque ela num cardápio ou dentro de outra categoria.";
  });
}

export default function SectionsPage({ searchParams }: PageProps<"/admin/categorias">) {
  return (
    <>
      <PageHeader
        title="Categorias"
        description="Categorias guardam itens e outras categorias. Um cardápio mostra as categorias de cima; as de dentro aparecem ao tocar."
      />
      <Streamed fallback={<FormSkeleton cards={3} fields={3} />}>
        <SectionList searchParams={searchParams} />
      </Streamed>
    </>
  );
}

async function SectionList({ searchParams }: Pick<PageProps<"/admin/categorias">, "searchParams">) {
  // `?abrir=<id>` opens that category, for the links on an item's page (COM-191).
  const { abrir } = await searchParams;
  const loaded = await load(() =>
    Promise.all([loadCatalogue(), asOwner((headers) => coreApi().GET("/v2/admin/menus", { headers }))]),
  );
  if ("error" in loaded) return <LoadError message={loaded.error} />;
  const [catalogue, menus] = loaded.data;
  const parents = parentsOf(catalogue, menus);
  // Sections on a menu first, then the ones inside others, then the loose ones.
  const rank = (s: Section) => {
    const where = parents("CATEGORY", s.id);
    return where.some((p) => p.startsWith("Cardápio ")) ? 0 : where.length ? 1 : 2;
  };
  const sections = [...catalogue.sections].sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "pt-BR"),
  );
  return (
    <>
      <div className="flex flex-col gap-3">
        {sections.map((section) => (
          <SectionCard
            key={section.id}
            section={section}
            catalogue={catalogue}
            where={parents("CATEGORY", section.id)}
            open={abrir === section.id}
          />
        ))}
      </div>
      <Card>
        <h2 className="mb-4 text-lg font-bold tracking-[-0.01em]">Nova categoria</h2>
        <ActionForm action={saveSection} resetOnSave className="flex flex-col gap-4">
          <input type="hidden" name="sectionId" value="" />
          <input type="hidden" name="available" value="on" />
          <TextsFields entity={null} namePlaceholder="Doces" />
          <div>
            <SubmitButton pendingLabel="Criando…">Criar categoria</SubmitButton>
          </div>
        </ActionForm>
      </Card>
    </>
  );
}

function contentChoices(catalogue: Catalogue, self: string): Choice[] {
  const options = optionIds(catalogue);
  const sections = catalogue.sections
    .filter((s) => s.id !== self)
    .map((s) => ({ value: `CATEGORY:${s.id}`, label: `Categoria · ${s.name}` }));
  const products = catalogue.items
    .filter((i) => !options.has(i.id) || i.type !== "ITEM")
    .map((i) => ({ value: `${i.type}:${i.id}`, label: i.name }));
  return [...products.sort((a, b) => a.label.localeCompare(b.label, "pt-BR")), ...sections];
}

/** A content row with what the owner checks at a glance (COM-187). */
function contentRow(link: Link, catalogue: Catalogue): ContentRow {
  const images = new Map(catalogue.images.map((i) => [i.id, i.url]));
  const photo = (links: Link[]) => images.get(imageOf(links) ?? "") ?? null;
  if (link.type === "CATEGORY") {
    const sub = catalogue.sections.find((s) => s.id === link.id);
    const count = sub?.links.filter((l) => l.type !== "IMAGE").length ?? 0;
    return {
      ...link,
      name: sub?.name ?? link.id,
      kind: `Subcategoria · ${count} ${count === 1 ? "item" : "itens"}`,
      imageUrl: sub ? photo(sub.links) : null,
      price: null,
      unavailable: sub?.available === false,
      groups: [],
      href: null,
    };
  }
  const items = new Map(catalogue.items.map((i) => [i.id, i]));
  const groups = new Map(catalogue.groups.map((g) => [g.id, g.name]));
  const item = items.get(link.id);
  if (!item) return { ...link, name: link.id, kind: "", imageUrl: null, price: null, unavailable: false, groups: [], href: null };
  let price: string | null = item.price == null ? null : formatMoney(item.price);
  if (item.type === "SIZED_ITEM") {
    const sizes = item.links.flatMap((l) => (l.type === "ITEM" ? [items.get(l.id)?.price] : [])).filter((p) => p != null);
    price = sizes.length ? `a partir de ${formatMoney(Math.min(...sizes))}` : null;
  }
  return {
    ...link,
    name: item.name,
    kind: TYPE_LABEL[item.type] ?? item.type,
    imageUrl: photo(item.links),
    price,
    unavailable: item.available === false,
    groups: item.links.flatMap((l) =>
      l.type === "MODIFIERS" || l.type === "COMBO_MAIN" || l.type === "COMBO_SIDE" ? [groups.get(l.id) ?? l.id] : [],
    ),
    href: `/admin/itens/${encodeURIComponent(item.id)}`,
  };
}

function SectionCard({
  section,
  catalogue,
  where,
  open,
}: {
  section: Section;
  catalogue: Catalogue;
  where: string[];
  open: boolean;
}) {
  const contents = section.links.filter((l) => l.type !== "IMAGE");
  const products = contents.filter((l) => l.type !== "CATEGORY").length;
  const subsections = contents.length - products;
  return (
    <details id={section.id} open={open} className="group scroll-mt-4 rounded-[14px] border border-line bg-surface">
      {open && <ScrollHere />}
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-5 py-4 [&::-webkit-details-marker]:hidden">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 shrink-0 fill-none stroke-current stroke-2 text-muted transition-transform group-open:rotate-90"><path d="M9 6l6 6-6 6" /></svg>
        <span className="text-lg font-bold tracking-[-0.01em]">{section.name}</span>
        {section.available === false && <Badge tone="danger">Oculta</Badge>}
        {(section.availableHours?.length ?? 0) > 0 && <Badge tone="warn">Com horário</Badge>}
        {where.length === 0 && <Badge tone="danger">Fora do cardápio</Badge>}
        <span className="w-full text-xs font-medium text-muted sm:ml-auto sm:w-auto">
          {products} {products === 1 ? "item" : "itens"}
          {subsections > 0 && ` · ${subsections} ${subsections === 1 ? "subcategoria" : "subcategorias"}`}
          {where.length > 0 && ` · em ${where.join(", ")}`}
        </span>
      </summary>
      <div className="flex flex-col gap-5 border-t border-line px-5 py-5">
        <SectionContents
          sectionId={section.id}
          sectionName={section.name}
          rows={contents.map((l) => contentRow(l, catalogue))}
          choices={contentChoices(catalogue, section.id)}
        />
        <ActionForm action={saveSection} saveBar="Salvar categoria" className="flex flex-col gap-5 border-t border-line pt-5">
          <input type="hidden" name="sectionId" value={section.id} />
          <TextsFields entity={section} description />
          <Switch name="available" label="Mostrar no totem" defaultChecked={section.available !== false} />
          <ImageField current={imageOf(section.links)} images={catalogue.images} />
          <HoursFields hours={section.availableHours ?? []} toggle legend="Horário da categoria" />
        </ActionForm>
        <DeleteButton kind="section" id={section.id} name={section.name} label="Apagar categoria" />
      </div>
    </details>
  );
}
