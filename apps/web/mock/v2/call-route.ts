// Test helper: calls the mock's routes as server.ts does, without the server or Prism.

import type { Reply, Request } from "../http";
import { adminRoutes } from "./routes-admin";
import { guestRoutes } from "./routes-guest";
import { kitchenRoutes } from "./routes-kitchen";

export function call(method: string, url: string, { token, body = null }: { token?: string; body?: unknown } = {}): Reply {
  const { pathname, searchParams } = new URL(url, "http://mock");
  const route = [...guestRoutes, ...kitchenRoutes, ...adminRoutes].find(([m, p]) => m === method && p.test(pathname));
  if (!route) throw new Error(`no route for ${method} ${pathname}`);
  const [, pattern, handler] = route;
  const req: Request = {
    method,
    path: pathname,
    query: searchParams,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    raw: Buffer.alloc(0),
    body,
    ip: "127.0.0.1",
  };
  return handler(req, pattern.exec(pathname)!.slice(1));
}

const accessToken = (path: string, body: unknown) => (call("POST", path, { body }).body as { accessToken: string }).accessToken;

export const ownerToken = () => accessToken("/v2/admin/auth/login", { email: "dono@padaria.test", password: "padaria-teste" });
export const kitchenToken = () => accessToken("/v2/devices/auth", { deviceId: "KITCHEN-TBT-001", deviceSecret: "kitchen-s3cr3t" });
