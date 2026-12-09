// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BUNDLED } from "@/lib/kiosk/strings";

import { OrderTypeScreen } from "./order-type-screen";
import { strings } from "./test-journey";

function renderChoice(s = strings) {
  const on = { onPick: vi.fn(), onCancel: vi.fn() };
  render(<OrderTypeScreen strings={s} {...on} />);
  return on;
}

describe("OrderTypeScreen (take-out, COM-204)", () => {
  it("asks where the guest will eat, with one large button per type", () => {
    renderChoice();
    expect(screen.getByRole("heading", { level: 1, name: "Onde você vai comer?" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Comer aqui" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Para levar" })).toBeTruthy();
  });

  it("starts the journey with the type tapped", () => {
    const on = renderChoice();
    fireEvent.click(screen.getByRole("button", { name: "Para levar" }));
    expect(on.onPick).toHaveBeenLastCalledWith("TAKE_OUT");
    fireEvent.click(screen.getByRole("button", { name: "Comer aqui" }));
    expect(on.onPick).toHaveBeenLastCalledWith("DINEIN");
  });

  it("goes back to the attract screen from 'Início'", () => {
    const on = renderChoice();
    fireEvent.click(screen.getByRole("button", { name: strings["nav.home"] }));
    expect(on.onCancel).toHaveBeenCalledTimes(1);
    expect(on.onPick).not.toHaveBeenCalled();
  });

  it("speaks English for a guest in English", () => {
    renderChoice(BUNDLED.en);
    expect(screen.getByRole("heading", { level: 1, name: "Where will you eat?" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Eat in" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Take away" })).toBeTruthy();
  });
});
