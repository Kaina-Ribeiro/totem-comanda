import Link from "next/link";
import { redirect } from "next/navigation";

import { refreshAdmin } from "@/app/admin/(panel)/catalogue-actions";
import { DeleteButton, HoursFields, TextsFields } from "@/components/admin/catalogue-fields";
import { ActionForm, SubmitButton } from "@/components/admin/form";
import { LinkList } from "@/components/admin/link-list";
import { FormSkeleton, Streamed } from "@/components/admin/skeleton";
import { Badge, Card, Field, LoadError, PageHeader, Select } from "@/components/admin/ui";
import { attemptCatalogue, type Catalogue, loadCatalogue } from "@/lib/admin/catalogue";
import { type AdminMenu, type Hours, readHours, readMenu } from "@/lib/admin/catalogue-form";
import { type FormState, load, saveBoth, text } from "@/lib/admin/form";
import { hoursText } from "@/lib/admin/hours";
import { categoryRow } from "@/lib/admin/list-rows";
import { asOwner } from "@/lib/admin/session";
import { coreApi } from "@/lib/core/client";
import { isServed } from "@/lib/core/served";

const FORCE_HOURS = [1, 2, 4, 8];

const putMenu = (body: AdminMenu) =>
  asOwner((headers) => coreApi().PUT("/v2/admin/menus/{menuId}", { headers, params: { path: { menuId: body.id } }, body }));

const getMenu = async (menuId: string) => {
  const menus = await asOwner((headers) => coreApi().GET("/v2/admin/menus", { headers }));
  return menus.find((m) => m.id === menuId) ?? null;
};

const menuHref = (menuId: string) => `/admin/cardapios?cardapio=${encodeURIComponent(menuId)}`;

async function createMenu(_: FormState, form: FormData): Promise<FormState> {
  "use server";
  let createdId: string | null = null;
  const state = await attemptCatalogue(async () => {
    const menu = readMenu(form, null);
    await putMenu(menu);
    await refreshAdmin();
    createdId = menu.id;
    return "Cardápio criado.";
  });
  // The new menu opens in the editor, where it gets categories and hours (COM-192).
  if (createdId) redirect(menuHref(createdId));
  return state;
}

async function saveMenu(_: FormState, form: FormData): Promise<FormState> {
  "use server";
  const menuId = text(form, "menuId");
  return attemptCatalogue(async () => {
    const current = await getMenu(menuId);
    if (!current) return { error: "Esse cardápio não existe mais. Recarregue a página." };
    const next = readMenu(form, current);
    const windows = readHours(form);
    const before: AdminMenu = { id: current.id, name: current.name, translations: current.translations, root: current.root };
    // Two calls: the menu is put back if the hours fail (COM-129).
    await saveBoth(
      JSON.stringify(before) === JSON.stringify(next)
        ? null
        : { label: "o cardápio", save: () => putMenu(next), undo: () => putMenu(before) },
      {
        label: "os horários",
        save: () =>
          asOwner((headers) =>
            coreApi().PUT("/v2/admin/menus/{menuId}/schedules", { headers, params: { path: { menuId } }, body: windows }),
          ),
      },
    );
    await refreshAdmin();
    return "Salvo. O totem troca de cardápio sozinho em até 45 s.";
  });
}

async function forceMenu(_: FormState, form: FormData): Promise<FormState> {
  "use server";
  const menuId = text(form, "menuId");
  return attemptCatalogue(async () => {
    if (text(form, "intent") === "clear") {
      await asOwner((headers) =>
        coreApi().DELETE("/v2/admin/menus/{menuId}/force", { headers, params: { path: { menuId } } }),
      );
      await refreshAdmin();
      return "De volta ao horário normal.";
    }
    const hours = Number(text(form, "hours")) || 1;
    await asOwner((headers) =>
      coreApi().POST("/v2/admin/menus/{menuId}/force", {
        headers,
        params: { path: { menuId } },
        body: { until: new Date(Date.now() + hours * 3_600_000).toISOString() },
      }),
    );
    await refreshAdmin();
    return `Forçado por ${hours} h. O totem troca em até 45 s.`;
  });
}

export default function MenusPage({ searchParams }: PageProps<"/admin/cardapios">) {
  return (
    <>
      <PageHeader
        title="Cardápios"
        description="Cada cardápio mostra suas categorias nos horários dele; o totem troca sozinho. Fora de todos, mostra Fechado."
      />
      <Streamed fallback={<FormSkeleton />}>
        <Menus searchParams={searchParams} />
      </Streamed>
    </>
  );
}

const untilFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});

type MenuWithHours = { menu: AdminMenu; windows: Hours[] };

/**
 * The menus on the left, the chosen one (`?cardapio=`) on the right (COM-192,
 * canvas A10): its categories, saved at once, then its name and hours.
 */
async function Menus({ searchParams }: Pick<PageProps<"/admin/cardapios">, "searchParams">) {
  const { cardapio } = await searchParams;
  const loaded = await load(async () => {
    const [menus, catalogue] = await Promise.all([
      asOwner((headers) => coreApi().GET("/v2/admin/menus", { headers })),
      loadCatalogue(),
    ]);
    const schedules = await Promise.all(
      menus.map((menu) =>
        asOwner((headers) =>
          coreApi().GET("/v2/admin/menus/{menuId}/schedules", { headers, params: { path: { menuId: menu.id } } }),
        ),
      ),
    );
    return { catalogue, menus: menus.map((menu, i) => ({ menu, windows: schedules[i] })) };
  });
  if ("error" in loaded) return <LoadError message={loaded.error} />;
  const { menus, catalogue } = loaded.data;
  // Read per request, after the owner calls above (COM-177).
  const canForce = isServed("force-menu");
  const chosen =
    menus.find((m) => m.menu.id === cardapio) ?? menus.find((m) => m.menu.isActive) ?? menus[0] ?? null;
  return (
    // Phone: the list, the chosen menu, then "Novo cardápio". Wide: the list and
    // "Novo cardápio" on the left, the chosen menu on the right (canvas A10).
    <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] min-[1100px]:grid-rows-[auto_1fr]">
      <MenuPicker menus={menus} chosen={chosen?.menu.id ?? null} />
      {chosen && <MenuEditor key={chosen.menu.id} {...chosen} catalogue={catalogue} canForce={canForce} />}
      <Card className="min-[1100px]:col-start-1 min-[1100px]:row-start-2">
        <h2 className="mb-4 text-lg font-bold tracking-[-0.01em]">Novo cardápio</h2>
        <ActionForm action={createMenu} resetOnSave className="flex flex-col gap-4">
          <TextsFields entity={null} namePlaceholder="Noite" />
          <div>
            <SubmitButton pendingLabel="Criando…">Criar cardápio</SubmitButton>
          </div>
        </ActionForm>
      </Card>
    </div>
  );
}

function MenuBadges({ menu, windows }: MenuWithHours) {
  return (
    <>
      {menu.isActive && <Badge tone="ok">No totem agora</Badge>}
      {menu.forcedUntil && <Badge tone="warn">Forçado até {untilFormat.format(new Date(menu.forcedUntil))}</Badge>}
      {windows.length === 0 && <Badge tone="danger">Sem horário</Badge>}
      {menu.root.length === 0 && <Badge tone="danger">Sem categorias</Badge>}
    </>
  );
}

function MenuPicker({ menus, chosen }: { menus: MenuWithHours[]; chosen: string | null }) {
  if (menus.length === 0) {
    return (
      <Card>
        <p className="text-sm text-muted">Nenhum cardápio ainda: o totem mostra Fechado. Crie o primeiro abaixo.</p>
      </Card>
    );
  }
  return (
    <nav aria-label="Cardápio a editar" className="flex min-w-0 flex-col gap-2.5">
      {menus.map(({ menu, windows }) => {
        const current = menu.id === chosen;
        const count = menu.root.length;
        return (
          <Link
            key={menu.id}
            href={menuHref(menu.id)}
            aria-current={current ? "true" : undefined}
            className={`flex flex-col gap-1.5 rounded-[14px] border px-4 py-3.5 transition-colors ${
              current ? "border-accent bg-[#fbf8f3] shadow-[inset_0_0_0_1px_var(--color-accent)]" : "border-line bg-surface hover:bg-hover"
            }`}
          >
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-base font-extrabold">{menu.name}</span>
              <span className="flex flex-wrap gap-1.5">
                <MenuBadges menu={menu} windows={windows} />
              </span>
            </span>
            {windows.length > 0 && <span className="text-[13px] font-semibold text-muted">{hoursText(windows)}</span>}
            <span className="text-[13px] font-bold text-muted">
              {count} {count === 1 ? "categoria" : "categorias"}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function MenuEditor({
  menu,
  windows,
  catalogue,
  canForce,
}: MenuWithHours & {
  catalogue: Catalogue;
  /** False when the Core API does not serve forcing a menu: the form is left out. */
  canForce: boolean;
}) {
  const choices = catalogue.sections
    .map((s) => ({ value: `CATEGORY:${s.id}`, label: s.name }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  return (
    <section
      aria-labelledby="menu-editor"
      className="flex min-w-0 flex-col gap-4 min-[1100px]:col-start-2 min-[1100px]:row-span-2 min-[1100px]:row-start-1"
    >
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="menu-editor" className="text-xl font-bold tracking-[-0.02em]">
            Editar: {menu.name}
          </h2>
          <MenuBadges menu={menu} windows={windows} />
        </div>
        <LinkList
          target={{ kind: "menu", id: menu.id }}
          photos
          text={{
            label: `Categorias de ${menu.name}`,
            title: "Categorias, na ordem do totem",
            empty: "Nenhuma categoria: o totem não teria o que mostrar.",
            from: "do cardápio",
            pick: {
              label: "Adicionar categoria",
              placeholder: "Adicionar categoria…",
              emptyText: "Todas as categorias já estão aqui.",
              createHref: "/admin/categorias/nova",
              createLabel: "Criar categoria",
            },
          }}
          rows={menu.root.map((l) => categoryRow(catalogue, l, { kind: "Categoria", menuId: menu.id }))}
          choices={choices}
        />
      </Card>

      <ActionForm action={saveMenu} saveBar="Salvar cardápio" className="flex flex-col gap-4">
        <input type="hidden" name="menuId" value={menu.id} />
        <Card className="flex flex-col gap-5">
          <TextsFields entity={menu} />
          <HoursFields hours={windows} legend="Horários (fim antes do início passa da meia-noite)" />
        </Card>
      </ActionForm>

      {canForce && (
        <Card>
          <ActionForm action={forceMenu} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="menuId" value={menu.id} />
            <Field label="Forçar este cardápio agora por">
              <Select name="hours" defaultValue={2}>
                {FORCE_HOURS.map((h) => (
                  <option key={h} value={h}>
                    {h} h
                  </option>
                ))}
              </Select>
            </Field>
            <SubmitButton variant="secondary" name="intent" value="force">
              Forçar
            </SubmitButton>
            {menu.forcedUntil && (
              <SubmitButton variant="secondary" name="intent" value="clear">
                Voltar ao horário
              </SubmitButton>
            )}
          </ActionForm>
        </Card>
      )}

      <div>
        <DeleteButton kind="menu" id={menu.id} name={menu.name} label="Apagar cardápio" then="/admin/cardapios" />
        <p className="mt-2 text-xs text-muted">As categorias continuam existindo e podem estar em outros cardápios.</p>
      </div>
    </section>
  );
}
