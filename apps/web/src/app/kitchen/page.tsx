import { Suspense } from "react";

import { DeviceGate } from "@/components/device-gate";
import { KitchenBoard } from "@/components/kitchen/kitchen-board";
import { KitchenOffline } from "@/components/kitchen/kitchen-offline";
import { unservedFeatures } from "@/lib/core/served";
import { getKitchenPace, listKitchenOrders, listUnavailable } from "@/lib/kitchen/core";

export default function KitchenPage() {
  return (
    <Suspense>
      <DeviceGate area="kitchen">{() => <Board />}</DeviceGate>
    </Suspense>
  );
}

/** First paint with the open orders; the board keeps itself current from there. */
async function Board() {
  const [orders, collected, pace, unavailable] = await Promise.all([
    listKitchenOrders(),
    listKitchenOrders("collected"),
    getKitchenPace(),
    listUnavailable(),
  ]);
  if (!orders.ok) return <KitchenOffline />;
  const renderedAt = serverTime();
  return (
    <KitchenBoard
      initial={orders.data}
      initialCollected={collected.ok ? collected.data : []}
      initialPace={pace.ok ? pace.data : null}
      initialUnavailable={unavailable.ok ? unavailable.data : []}
      unserved={unservedFeatures()}
      renderedAt={renderedAt}
    />
  );
}

/**
 * The server's clock for this request. A server component renders once per
 * request, so reading it here is stable; the board hydrates with it (COM-211).
 */
function serverTime(): number {
  return Date.now();
}
