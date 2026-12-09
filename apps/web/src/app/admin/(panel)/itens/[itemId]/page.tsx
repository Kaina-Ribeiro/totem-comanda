import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumb } from "@/components/admin/breadcrumb";
import { TitledFormSkeleton, Streamed } from "@/components/admin/skeleton";
import { Badge, Card, LoadError, PageHeader } from "@/components/admin/ui";
import { loadCatalogue } from "@/lib/admin/catalogue";
import { load } from "@/lib/admin/form";
import { placesOf } from "@/lib/admin/item-sections";
import { asOwner } from "@/lib/admin/session";
import { itemTrail } from "@/lib/admin/trail";
import { coreApi } from "@/lib/core/client";
import { isServed } from "@/lib/core/served";

import { TYPE_LABEL } from "@/components/admin/catalogue-fields";

import { ItemForm } from "../item-form";

export default function EditItemPage({ params, searchParams }: PageProps<"/admin/itens/[itemId]">) {
  return (
    <Streamed fallback={<TitledFormSkeleton />}>
      <EditItem params={params} searchParams={searchParams} />
    </Streamed>
  );
}

async function EditItem({ params, searchParams }: PageProps<"/admin/itens/[itemId]">) {
  const [{ itemId: rawId }, { novo, categoria, cardapio }] = await Promise.all([params, searchParams]);
  const itemId = decodeURIComponent(rawId);
  const loaded = await load(() =>
    Promise.all([loadCatalogue(), asOwner((headers) => coreApi().GET("/v2/admin/menus", { headers }))]),
  );
  if ("error" in loaded) return <LoadError message={loaded.error} />;
  const [catalogue, menus] = loaded.data;
  const item = catalogue.items.find((i) => i.id === itemId);
  if (!item) notFound();
  // Where it shows, each as a link to it (COM-188, COM-191).
  const places = placesOf(catalogue, item);
  // Cardápio › Categoria › Item, through where it was opened from (COM-192).
  const trail = itemTrail(catalogue.sections, menus, item, {
    sectionId: typeof categoria === "string" ? categoria : undefined,
    menuId: typeof cardapio === "string" ? cardapio : undefined,
  });
  return (
    <>
      <Breadcrumb trail={trail} />
      <PageHeader title={item.name} description={TYPE_LABEL[item.type]} />
      {novo && (
        <Card className="bg-butter">
          <p className="text-sm font-semibold">
            Item criado. Complete abaixo e coloque ele numa categoria em{" "}
            <Link href="/admin/categorias" className="underline">
              Categorias
            </Link>{" "}
            (ou como opção em{" "}
            <Link href="/admin/grupos" className="underline">
              Grupos de opções
            </Link>
            ) para aparecer no totem.
          </p>
        </Card>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-muted">Aparece em:</span>
        {places.length === 0 && <Badge tone="danger">Nenhum lugar</Badge>}
        {places.map((p) => (
          <Link key={p.key} href={p.href} className="hover:underline">
            <Badge>{p.label}</Badge>
          </Link>
        ))}
      </div>
      <ItemForm item={item} catalogue={catalogue} takeOut={isServed("take-out")} />
    </>
  );
}
