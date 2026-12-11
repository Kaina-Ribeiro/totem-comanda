import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ShownSwitch } from "@/components/admin/shown-switch";
import { ItemListSkeleton, Streamed } from "@/components/admin/skeleton";
import { Badge, Card, LoadError, PageHeader } from "@/components/admin/ui";
import { imageOf, loadCatalogue } from "@/lib/admin/catalogue";
import type { Section } from "@/lib/admin/catalogue-form";
import { load } from "@/lib/admin/form";
import { categoryCount, categoryHref, kioskGap } from "@/lib/admin/list-rows";
import { asOwner } from "@/lib/admin/session";
import { coreApi } from "@/lib/core/client";

export default function SectionsPage({ searchParams }: PageProps<"/admin/categorias">) {
  return (
    <>
      <PageHeader
        title="Categorias"
        description="Toque numa categoria para ver os itens dela. A ordem no totem é a de cada cardápio, em Cardápios."
        actions={
          <Link
            href="/admin/categorias/nova"
            className="flex h-10 items-center gap-1.5 rounded-[10px] bg-accent px-4 text-sm font-bold text-on-accent transition-transform active:scale-[.98]"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 fill-none stroke-current stroke-[2.6]">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Nova categoria
          </Link>
        }
      />
      <Streamed fallback={<ItemListSkeleton rows={5} />}>
        <SectionList searchParams={searchParams} />
      </Streamed>
    </>
  );
}

/**
 * The lean list (COM-192, canvas A11): photo, name, how many items can be
 * sold, the menus that show it and "No totem"; each row opens the category's page.
 */
async function SectionList({ searchParams }: Pick<PageProps<"/admin/categorias">, "searchParams">) {
  // The links of COM-191 (`?abrir=<id>`) now go to the category's own page.
  const { abrir } = await searchParams;
  if (typeof abrir === "string" && abrir) redirect(categoryHref(abrir));
  const loaded = await load(() =>
    Promise.all([loadCatalogue(), asOwner((headers) => coreApi().GET("/v2/admin/menus", { headers }))]),
  );
  if ("error" in loaded) return <LoadError message={loaded.error} />;
  const [catalogue, menus] = loaded.data;
  const menusOf = (s: Section) => menus.filter((m) => m.root.some((l) => l.type === "CATEGORY" && l.id === s.id));
  const parentsOf = (s: Section) =>
    catalogue.sections.filter((p) => p.links.some((l) => l.type === "CATEGORY" && l.id === s.id));
  // Sections on a menu first, then the ones inside others, then the loose ones.
  const rank = (s: Section) => (menusOf(s).length ? 0 : parentsOf(s).length ? 1 : 2);
  const sections = [...catalogue.sections].sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "pt-BR"),
  );
  const images = new Map(catalogue.images.map((i) => [i.id, i.url]));
  if (sections.length === 0) {
    return (
      <Card>
        <p className="text-sm text-muted">Nenhuma categoria ainda. Crie a primeira em “Nova categoria”.</p>
      </Card>
    );
  }
  return (
    <Card className="p-0">
      <ul className="divide-y divide-line">
        {sections.map((section) => {
          const image = images.get(imageOf(section.links) ?? "");
          const inMenus = menusOf(section);
          const inside = parentsOf(section);
          const gap = kioskGap(catalogue, section);
          return (
            <li key={section.id} className="flex items-center gap-3 py-2 pr-3 pl-2 sm:gap-4 sm:pr-5 sm:pl-3">
              <Link
                href={categoryHref(section.id)}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-[10px] p-1.5 transition-colors hover:bg-ground sm:gap-4"
              >
                <span className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-wheat sm:size-16">
                  {image && <Image src={image} alt="" fill sizes="64px" className="object-cover" />}
                </span>
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="line-clamp-2 text-base font-extrabold break-words">{section.name}</span>
                  <span className="text-[13px] font-semibold text-muted">{categoryCount(catalogue, section)}</span>
                  <span className="flex flex-wrap gap-1.5">
                    {inMenus.map((m) => (
                      <span key={m.id} className="rounded-full bg-hover px-2.5 py-1 text-[11px] font-extrabold text-ink">
                        {m.name}
                      </span>
                    ))}
                    {inside.map((p) => (
                      <span key={p.id} className="rounded-full bg-ground px-2.5 py-1 text-[11px] font-bold text-muted">
                        dentro de {p.name}
                      </span>
                    ))}
                    {inMenus.length === 0 && inside.length === 0 && <Badge tone="danger">Fora do cardápio</Badge>}
                    {gap && <Badge tone="danger">{gap}</Badge>}
                    {(section.availableHours?.length ?? 0) > 0 && <Badge tone="warn">Com horário</Badge>}
                  </span>
                </span>
              </Link>
              <ShownSwitch sectionId={section.id} name={section.name} shown={section.available !== false} />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
