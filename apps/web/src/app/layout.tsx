import { SerwistProvider } from "@serwist/turbopack/react";
import type { Metadata, Viewport } from "next";
import { Fraunces, Manrope } from "next/font/google";

import { OfflineOverlay } from "@/components/offline/offline-overlay";

import "./globals.css";

// Variable fonts: Fraunces covers weights 500-600 and the italic brand name,
// with the optical-size axis the prototype uses (opsz 9..144).
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Comanda",
  applicationName: "Comanda",
};

export const viewport: Viewport = {
  themeColor: "#4e3426",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${fraunces.variable} ${manrope.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* reloadOnOnline off: a reload when the network comes back lost the basket and a Pix
            just paid (audit 9 Dec 2026); useOffline and the overlay recover instead.
            cacheOnNavigation off: it made the worker render every navigation a second time. */}
        <SerwistProvider swUrl="/serwist/sw.js" reloadOnOnline={false} cacheOnNavigation={false}>
          {children}
          <OfflineOverlay />
        </SerwistProvider>
      </body>
    </html>
  );
}
