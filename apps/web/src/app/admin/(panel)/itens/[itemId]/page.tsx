import Link from "next/link";
import { notFound } from "next/navigation";

import { TitledFormSkeleton, Streamed } from "@/components/admin/skeleton";
import { Badge, Card, LoadError, PageHeader } from "@/components/admin/ui";
import { loadCatalogue } from "@/lib/admin/catalogue";
import { load } from "@/lib/admin/form";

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
  const [{ itemId: rawId }, { novo }] = await Promise.all([params, searchParams]);
  const itemId = decodeURIComponent(rawId);
  const loaded = await load(loadCatalogue);
  if ("error" in loaded) return <LoadError message={loaded.error} />;
  const catalogue = loaded.data;
  const item = catalogue.items.find((i) => i.id === itemId);
  if (!item) notFound();
  // Where it shows: each category and group, as a link to it (COM-188).
  const sectionsWith = catalogue.sections.filter((s) => s.links.some((l) => l.type !== "IMAGE" && l.id === item.id));
  const groupsWith = catalogue.groups.filter((g) => g.links.some((l) => l.id === item.id));
  return (
    <>
      <PageHeader
        title={item.name}
        description={TYPE_LABEL[item.type]}
        actions={
          <Link href="/admin/itens" className="text-sm font-bold text-detail-text">
            ← Itens
          </Link>
        }
      />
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
        {sectionsWith.length + groupsWith.length === 0 && <Badge tone="danger">Nenhum lugar</Badge>}
        {sectionsWith.map((s) => (
          <Link key={`cat-${s.id}`} href={`/admin/categorias#${encodeURIComponent(s.id)}`} className="hover:underline">
            <Badge>Categoria · {s.name}</Badge>
          </Link>
        ))}
        {groupsWith.map((g) => (
          <Link key={`grp-${g.id}`} href={`/admin/grupos/${encodeURIComponent(g.id)}`} className="hover:underline">
            <Badge>Grupo · {g.name}</Badge>
          </Link>
        ))}
      </div>
      <ItemForm item={item} catalogue={catalogue} />
    </>
  );
}
