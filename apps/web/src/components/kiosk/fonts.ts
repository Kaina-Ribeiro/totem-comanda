import { Baloo_2, Nunito } from "next/font/google";

// The kiosk's own fonts (docs/pastelaria/SPEC.md), imported only by the kiosk and by
// Loja's preview of it, so the kitchen and the rest of the back office, which keep
// their own, never download them.
const baloo = Baloo_2({ variable: "--font-baloo", subsets: ["latin"] });
const nunito = Nunito({ variable: "--font-nunito", subsets: ["latin"] });

/** Defines `--font-baloo` and `--font-nunito`, which `.kiosk-theme` draws with. */
export const kioskFonts = `${baloo.variable} ${nunito.variable}`;
