import fs from "node:fs";
import path from "node:path";
import { applyProductBrandingToManifest, applyUiBranding, getProductBranding } from "./ui-branding.js";

export function readBrandedStaticIndexHtml(uiDist: string): string {
  return applyUiBranding(fs.readFileSync(path.join(uiDist, "index.html"), "utf-8"));
}

/**
 * The web manifest with the configured product name, or null when no custom
 * name is configured (or the file is missing), in which case the caller falls
 * through to the static file unchanged.
 */
export function readBrandedSiteManifest(uiDir: string, env: NodeJS.ProcessEnv = process.env): string | null {
  if (!getProductBranding(env).name) return null;
  const manifestPath = path.join(uiDir, "site.webmanifest");
  if (!fs.existsSync(manifestPath)) return null;
  return applyProductBrandingToManifest(fs.readFileSync(manifestPath, "utf-8"), env);
}
