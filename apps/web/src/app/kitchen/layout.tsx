import { Atkinson_Hyperlegible } from "next/font/google";

// The kitchen's own font (COM-178): Atkinson Hyperlegible, drawn by the Braille Institute
// for low vision, so the cooks read the board from a step away. Loaded here so the back
// office and the kiosk never download it.
const atkinson = Atkinson_Hyperlegible({
  variable: "--font-atkinson",
  subsets: ["latin"],
  weight: ["400", "700"],
});

/** The kitchen's large-type, dark look (`.kitchen-stage` in globals.css). */
export default function KitchenLayout({ children }: LayoutProps<"/kitchen">) {
  return <div className={`kitchen-stage ${atkinson.variable}`}>{children}</div>;
}
