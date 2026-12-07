import Image from "next/image";
import Form from "next/form";
import Link from "next/link";

import { TYPE_LABEL } from "@/components/admin/catalogue-fields";
import { ItemListSkeleton, Streamed } from "@/components/admin/skeleton";
import { Badge, Card, LoadError, PageHeader } from "@/components/admin/ui";
import { imageOf, loadCatalogue, optionIds } from "@/lib/admin/catalogue";
import type { AdminItem } from "@/lib/admin/catalogue-form";
import { load } from "@/lib/admin/form";
import { ITEM_FILTERS, type ItemFilter, itemFilter, matchesItem } from "@/lib/admin/item-list";
import { sectionIdsOf } from "@/lib/admin/item-sections";
import { formatMoney } from "@/lib/format/money";

const TABS = [
  ["", "Produtos"],
  ["opcoes", "Opções e tamanhos"],
] as const;

export default function ItemsPage({ searchParams }: PageProps<"/admin/itens">) {
  return (
    <>
      <PageHeader
        title="Itens"
        description="Produtos, tamanhos, combos e as opções dos grupos. Um produto entra no cardápio pelas categorias."
        actions={
          <Link
            href="/admin/itens/novo"
            className="rounded-[10px] bg-accent px-4 py-2.5 text-sm font-bold text-on-accent transition-transform active:scale-[.98]"
          >
            Novo item
          </Link>
        }
      />
      <Streamed fallback={<ItemListSkeleton />}>
        <ItemList searchParams={searchParams} />
      </Streamed>
    </>
  );
}

/** What the list shows as the price: Go's "a partir de" when it sent one. */
function priceLabel(item: AdminItem): string {
  if (item.type === "SIZED_ITEM") return item.displayPrice ? `a partir de ${formatMoney(item.displayPrice)}` : "por tamanho";
  return formatMoney(item.dineInPriceOverride ?? item.price);
}

/** The URL of this list with some of its settings changed (`undefined` drops one). */
function listHref(state: { tab: string; query: string; filter: ItemFilter }, change: Partial<typeof state>) {
  const next = { ...state, ...change };
  const params = new URLSearchParams();
  if (next.tab) params.set("ver", next.tab);
  if (next.query) params.set("q", next.query);
  if (next.filter !== "todos") params.set("filtro", next.filter);
  const query = params.toString();
  return query ? `/admin/itens?${query}` : "/admin/itens";
}

async function ItemList({ searchParams }: Pick<PageProps<"/admin/itens">, "searchParams">) {
  const { ver, q, filtro } = await searchParams;
  const tab = ver === "opcoes" ? "opcoes" : "";
  const query = typeof q === "string" ? q.trim() : "";
  const filter = itemFilter(typeof filtro === "string" ? filtro : undefined);
  const loaded = await load(loadCatalogue);
  if ("error" in loaded) return <LoadError message={loaded.error} />;
  const catalogue = loaded.data;
  const options = optionIds(catalogue);
  const isOption = (i: AdminItem) => i.type === "ITEM" && options.has(i.id);
  const images = new Map(catalogue.images.map((i) => [i.id, i.url]));
  const state = { tab, query, filter };
  const inTab = catalogue.items
    .filter((i) => (tab === "opcoes" ? isOption(i) : !isOption(i)))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const items = inTab.filter((i) =>
    matchesItem(i, { query, filter, inCategory: sectionIdsOf(catalogue.sections, i).length > 0 }),
  );
  // "Sem categoria" is about products; options live in groups.
  const filters = ITEM_FILTERS.filter(([value]) => tab !== "opcoes" || value !== "sem-categoria");
  return (
    <>
      <nav aria-label="Tipo de item" className="flex gap-1.5">
        {TABS.map(([value, label]) => (
          <Link
            key={value}
            href={value ? `/admin/itens?ver=${value}` : "/admin/itens"}
            aria-current={tab === value ? "page" : undefined}
            className={`rounded-xl px-3.5 py-2 text-sm font-bold transition-colors ${
              tab === value ? "bg-accent text-on-accent" : "bg-surface text-ink hover:bg-hover"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <Form action="/admin/itens" role="search" className="flex flex-wrap items-center gap-2">
        {tab && <input type="hidden" name="ver" value={tab} />}
        {filter !== "todos" && <input type="hidden" name="filtro" value={filter} />}
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Buscar item pelo nome"
          aria-label="Buscar item pelo nome"
          className="h-10 min-w-0 flex-1 rounded-[10px] border border-line bg-surface px-3 text-base text-ink outline-none focus:border-detail sm:max-w-sm"
        />
        <button type="submit" className="h-10 rounded-[10px] bg-accent px-4 text-sm font-bold text-on-accent">
          Buscar
        </button>
      </Form>
      <nav aria-label="Filtrar itens" className="flex flex-wrap gap-1.5">
        {filters.map(([value, label]) => (
          <Link
            key={value}
            href={listHref(state, { filter: value })}
            aria-current={filter === value ? "true" : undefined}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${
              filter === value ? "bg-ink text-surface" : "bg-ground text-ink hover:bg-hover"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <p className="text-xs font-semibold text-muted" aria-live="polite">
        {items.length === inTab.length
          ? `${items.length} ${items.length === 1 ? "item" : "itens"}`
          : `${items.length} de ${inTab.length} ${inTab.length === 1 ? "item" : "itens"}`}
        {query && ` · busca “${query}”`}
      </p>
      {items.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">
            {inTab.length === 0 ? "Nada aqui ainda." : "Nenhum item com essa busca e esse filtro."}
          </p>
        </Card>
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-line">
            {items.map((item) => {
              const image = images.get(imageOf(item.links) ?? "");
              return (
                <li key={item.id}>
                  <Link href={`/admin/itens/${encodeURIComponent(item.id)}`} className="flex items-center gap-4 px-5 py-3 hover:bg-ground">
                    <span className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-wheat">
                      {image && <Image src={image} alt="" fill sizes="48px" className="object-cover" />}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-semibold">{item.name}</span>
                      <span className="text-xs text-muted">{TYPE_LABEL[item.type]}</span>
                    </span>
                    {!item.available && <Badge tone="danger">Indisponível</Badge>}
                    <span className="shrink-0 text-sm font-semibold text-price">{priceLabel(item)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
