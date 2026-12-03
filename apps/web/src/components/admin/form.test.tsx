// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FormState } from "@/lib/admin/form";

import { shrinkPhotos } from "@/lib/admin/photos";

import { ActionForm, SubmitButton } from "./form";
import { Select } from "./ui";

vi.mock("@/lib/admin/photos", () => ({ shrinkPhotos: vi.fn(async () => null) }));

function renderForm(action: (state: FormState, form: FormData) => Promise<FormState>) {
  render(
    <ActionForm action={action}>
      <input aria-label="Preço para viagem" name="price" defaultValue="5,00" />
      <SubmitButton name="intent" value="save" pendingLabel="Salvando…">
        Salvar
      </SubmitButton>
    </ActionForm>,
  );
  return screen.getByLabelText<HTMLInputElement>("Preço para viagem");
}

async function typeAndSave(field: HTMLInputElement, value: string) {
  const user = userEvent.setup();
  await user.clear(field);
  await user.type(field, value);
  await user.click(screen.getByRole("button"));
}

describe("ActionForm (COM-138)", () => {
  it("keeps what the owner typed when the save fails", async () => {
    const field = renderForm(async () => ({
      error: "Algum campo está inválido.",
    }));
    await typeAndSave(field, "1e3");

    await screen.findByRole("alert");
    expect(field.value).toBe("1e3");
  });

  it("goes back to the saved values after a successful save", async () => {
    const field = renderForm(async () => ({ saved: "Salvo." }));
    await typeAndSave(field, "6,00");

    await screen.findByRole("status");
    expect(field.value).toBe("5,00");
  });

  it("sends the fields and the button that saved", async () => {
    const action = vi.fn<(state: FormState, form: FormData) => Promise<FormState>>(async () => ({
      saved: "Salvo.",
    }));
    const field = renderForm(action);
    await typeAndSave(field, "6,00");

    await screen.findByRole("status");
    const form = action.mock.calls[0][1];
    expect(form.get("price")).toBe("6,00");
    expect(form.get("intent")).toBe("save");
  });

  it("shows the button as busy while saving", async () => {
    let finish!: (state: FormState) => void;
    const field = renderForm(() => new Promise<FormState>((resolve) => (finish = resolve)));
    await typeAndSave(field, "6,00");

    expect(screen.getByRole<HTMLButtonElement>("button").textContent).toBe("Salvando…");
    expect(screen.getByRole<HTMLButtonElement>("button").disabled).toBe(true);
    finish({ saved: "Salvo." });
    await screen.findByRole("status");
    expect(screen.getByRole("button").textContent).toBe("Salvar");
  });
});

/** A page with a photo select, re-rendered with what was saved, as the server does. */
function PhotoPage({ action }: { action: (form: FormData) => FormState }) {
  const [photo, setPhoto] = useState("");
  return (
    <ActionForm
      action={async (_, form) => {
        const state = action(form);
        if (state.saved) setPhoto("img-new");
        return state;
      }}
    >
      <Select name="image" aria-label="Foto escolhida" defaultValue={photo}>
        <option value="">Sem foto</option>
        <option value="img-old">Antiga</option>
        {photo && <option value={photo}>Nova</option>}
      </Select>
      <input type="file" name="imageFile" aria-label="Enviar foto nova" />
      <SubmitButton>Salvar</SubmitButton>
    </ActionForm>
  );
}

describe("ActionForm with photos (COM-183)", () => {
  afterEach(() => vi.mocked(shrinkPhotos).mockReset().mockResolvedValue(null));
  const select = () => screen.getByLabelText<HTMLSelectElement>("Foto escolhida");

  it("shows the saved photo after the save, so a second save keeps it", async () => {
    const sent: Array<FormDataEntryValue | null> = [];
    render(
      <PhotoPage
        action={(form) => {
          sent.push(form.get("image"));
          return { saved: "Salvo." };
        }}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button"));
    await screen.findByRole("status");
    expect(select().value).toBe("img-new");

    await user.click(screen.getByRole("button"));
    await vi.waitFor(() => expect(sent).toEqual(["", "img-new"]));
  });

  it("keeps the photo the owner picked when the save fails", async () => {
    render(<PhotoPage action={() => ({ error: "Não deu." })} />);
    const user = userEvent.setup();
    await user.selectOptions(select(), "img-old");
    await user.click(screen.getByRole("button"));
    await screen.findByRole("alert");
    expect(select().value).toBe("img-old");
  });

  it("says why a photo cannot be sent, without calling the server", async () => {
    vi.mocked(shrinkPhotos).mockResolvedValue("Não consegui abrir a foto.");
    const action = vi.fn(() => ({ saved: "Salvo." }));
    render(<PhotoPage action={action} />);
    const user = userEvent.setup();
    await user.upload(screen.getByLabelText("Enviar foto nova"), new File(["x"], "foto.heic"));
    await user.click(screen.getByRole("button"));
    expect((await screen.findByRole("alert")).textContent).toBe("Não consegui abrir a foto.");
    expect(action).not.toHaveBeenCalled();
  });
});
