import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumb } from "@/components/admin/breadcrumb";
import { DeleteButton } from "@/components/admin/catalogue-fields";
import { LinkList } from "@/components/admin/link-list";
import { Streamed, TitledFormSkeleton } from "@/components/admin/skeleton";
import { Badge, Card, LoadError, PageHeader } from "@/components/admin/ui";
import { type Catalogue, loadCatalogue, optionIds } from "@/lib/admin/catalogue";
import { load } from "@/lib/admin/form";
import { categoryHref, categoryCount, contentRow, kioskGap } from "@/lib/admin/list-rows";
import { asOwner } from "@/lib/admin/session";
import { categoryTrail } from "@/lib/admin/trail";
import { coreApi } from "@/lib/core/client";

import { SectionForm } from "../section-form";

export default function SectionPage({ params, searchParams }: PageProps<"/admin/categorias/[sectionId]">) {
  return (
    <Streamed fallback={<TitledFormSkeleton />}>
      <EditSection params={params} searchParams={searchParams} />
    </Streamed>
  );
}

/** What can go into a category: products (not options) and the other categories. */
function contentChoices(catalogue: Catalogue, self: string) {
  const options = optionIds(catalogue);
  const sections = catalogue.sections
    .filter((s) => s.id !== self)
    .map((s) => ({ value: `CATEGORY:${s.id}`, label: `Categoria · ${s.name}` }));
  const products = catalogue.items
    .filter((i) => !options.has(i.id) || i.type !== "ITEM")
    .map((i) => ({ value: `${i.type}:${i.id}`, label: i.name }));
  return [...products.sort((a, b) => a.label.localeCompare(b.label, "pt-BR")), ...sections];
}

/**
 * A category's own page (COM-192): its contents first (saved at once), then
 * its fields (sticky save bar), then the delete.
 */
async function EditSection({ params, searchParams }: PageProps<"/admin/categorias/[sectionId]">) {
  const [{ sectionId: rawId }, { cardapio, nova }] = await Promise.all([params, searchParams]);
  const sectionId = decodeURIComponent(rawId);
  const menuId = typeof cardapio === "string" ? cardapio : undefined;
  const loaded = await load(() =>
    Promise.all([loadCatalogue(), asOwner((headers) => coreApi().GET("/v2/admin/menus", { headers }))]),
  );
  if ("error" in loaded) return <LoadError message={loaded.error} />;
  const [catalogue, menus] = loaded.data;
  const section = catalogue.sections.find((s) => s.id === sectionId);
  if (!section) notFound();
  const inMenus = menus.filter((m) => m.root.some((l) => l.type === "CATEGORY" && l.id === section.id));
  const inside = catalogue.sections.filter((p) => p.links.some((l) => l.type === "CATEGORY" && l.id === section.id));
  const contents = section.links.filter((l) => l.type !== "IMAGE");
  const gap = kioskGap(catalogue, section);
  return (
    <>
      <Breadcrumb trail={categoryTrail(catalogue.sections, menus, section.id, menuId)} />
      <PageHeader title={section.name} description={categoryCount(catalogue, section)} />
      {nova && (
        <Card className="bg-butter">
          <p className="text-sm font-semibold">
            Categoria criada. Coloque itens nela abaixo e depois ponha ela num cardápio em{" "}
            <Link href="/admin/cardapios" className="underline">
              Cardápios
            </Link>{" "}
            para aparecer no totem.
          </p>
        </Card>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-muted">Aparece em:</span>
        {inMenus.length + inside.length === 0 && <Badge tone="danger">Fora do cardápio</Badge>}
        {inMenus.map((m) => (
          <Link key={m.id} href={`/admin/cardapios?cardapio=${encodeURIComponent(m.id)}`} className="hover:underline">
            <Badge>Cardápio · {m.name}</Badge>
          </Link>
        ))}
        {inside.map((p) => (
          <Link key={p.id} href={categoryHref(p.id)} className="hover:underline">
            <Badge>Categoria · {p.name}</Badge>
          </Link>
        ))}
        {gap && <Badge tone="danger">{gap}</Badge>}
      </div>
      <Card>
        <LinkList
          target={{ kind: "section", id: section.id }}
          photos
          text={{
            label: `Conteúdo de ${section.name}`,
            title: "Itens e subcategorias, na ordem do totem",
            empty: "Vazia: o totem não mostra categoria sem itens.",
            from: "da categoria",
            pick: {
              label: "Adicionar item ou subcategoria",
              placeholder: "Adicionar item existente…",
              emptyText: "Tudo já está aqui.",
              createHref: "/admin/itens/novo",
              createLabel: "Criar novo item",
            },
          }}
          rows={contents.map((l) => contentRow(catalogue, l, { sectionId: section.id, menuId }))}
          choices={contentChoices(catalogue, section.id)}
        />
      </Card>
      <SectionForm section={section} catalogue={catalogue} />
      <DeleteButton kind="section" id={section.id} name={section.name} label="Apagar categoria" then="/admin/categorias" />
    </>
  );
}
