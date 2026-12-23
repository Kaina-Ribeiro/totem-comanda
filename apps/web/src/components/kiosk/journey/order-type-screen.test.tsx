// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BUNDLED } from "@/lib/kiosk/strings";

import { OrderTypeScreen } from "./order-type-screen";
import { strings } from "./test-journey";

const shop = { name: "Padaria Teste", logo: null as string | null, tagline: "Pastéis, lanches e salgados" };

function renderChoice(s = strings, store = shop) {
  const onPick = vi.fn();
  render(<OrderTypeScreen strings={s} store={store} onPick={onPick} />);
  return { onPick };
}

describe("OrderTypeScreen (take-out, COM-204 and COM-214)", () => {
  it("asks how the guest wants the order, with one card per type", () => {
    renderChoice();
    expect(screen.getByRole("heading", { level: 1, name: "Como você quer seu pedido hoje?" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Comer aqui" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Para levar" })).toBeTruthy();
  });

  it("heads the screen with the store's name and the opening screen's subtitle", () => {
    renderChoice();
    expect(screen.getByText("Padaria Teste")).toBeTruthy();
    expect(screen.getByText("Pastéis, lanches e salgados")).toBeTruthy();
  });

  it("shows the logo instead of the name when the store has one", () => {
    renderChoice(strings, { ...shop, logo: "/media/logo.png" });
    expect(screen.getByRole("img", { name: "Padaria Teste" })).toBeTruthy();
    expect(screen.queryByText("Padaria Teste")).toBeNull();
  });

  it("starts the journey with the type tapped", () => {
    const { onPick } = renderChoice();
    fireEvent.click(screen.getByRole("button", { name: "Para levar" }));
    expect(onPick).toHaveBeenLastCalledWith("TAKE_OUT");
    fireEvent.click(screen.getByRole("button", { name: "Comer aqui" }));
    expect(onPick).toHaveBeenLastCalledWith("DINEIN");
  });

  it("has nothing to tap but the two cards (the idle guard takes an abandoned screen back)", () => {
    renderChoice();
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it("speaks English for a guest in English", () => {
    renderChoice(BUNDLED.en);
    expect(screen.getByRole("heading", { level: 1, name: "What service would you like today?" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Eat In" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Take Away" })).toBeTruthy();
  });
});
