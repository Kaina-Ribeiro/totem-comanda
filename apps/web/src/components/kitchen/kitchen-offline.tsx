import { AutoRefresh } from "@/components/auto-refresh";

/** How often the kitchen tries its first load again while the Core API cannot answer. */
export const KITCHEN_RETRY_MS = 5_000;

/**
 * The board could not load its orders: say so and try again by itself, as the
 * kiosk does, so a tablet that boots while the Core API is down recovers
 * without anyone reloading it (COM-120).
 *
 * Drawn for the kitchen tablet (1280 x 800, the board's dark ground and type),
 * not with the kiosk's 1080 x 1920 screen: that one only filled the top third
 * here and left the rest of the tablet light (COM-212).
 */
export function KitchenOffline() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-ground px-8 text-center text-on-dark">
      <span className="flex items-center gap-2.5 rounded-full bg-tray px-4 py-2 text-lg font-bold">
        <span aria-hidden="true" className="size-3 rounded-full bg-danger motion-safe:animate-pulse" />
        Sem conexão
      </span>
      <h1 className="text-[56px] leading-[1.1] font-bold tracking-[-0.01em] text-balance">Cozinha sem conexão</h1>
      <p className="max-w-[36ch] text-[26px] leading-[1.4] text-on-dark-muted">Tentando de novo em instantes.</p>
      <AutoRefresh everyMs={KITCHEN_RETRY_MS} />
    </main>
  );
}
