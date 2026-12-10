import packageJson from "../../package.json";

/**
 * The version a device reports in its heartbeat (Admin → Aparelhos).
 *
 * The release kit sets `APP_VERSION` to the deployed tag before every deploy
 * ("v0.12.3-rc", RELEASING.md § Cubeship adapter), so that wins. Without it
 * (local runs, a manual build) it is the package version plus the build's git
 * commit: "0.1.0+3f9c2a1". `GIT_SHA` is a build argument that is not refreshed on
 * every deploy, so it alone showed an old commit on itodev (COM-211).
 */
export function appVersion(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const tag = env.APP_VERSION?.trim();
  if (tag) return tag;
  return `${packageJson.version}+${env.GIT_SHA?.trim().slice(0, 7) || "dev"}`;
}
