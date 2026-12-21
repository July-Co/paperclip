/**
 * Operator-configured product branding. The server injects these values as
 * `<meta>` tags from the PAPERCLIP_BRAND_* environment variables (see
 * server/src/ui-branding.ts); without them every accessor returns the
 * upstream default, so an unbranded deployment renders exactly as before.
 */
export const DEFAULT_BRAND_NAME = "Paperclip";

function readMetaContent(name: string): string | null {
  if (typeof document === "undefined") return null;
  const content = document.querySelector(`meta[name="${name}"]`)?.getAttribute("content")?.trim();
  return content ? content : null;
}

/** The product name to show wherever the UI says "Paperclip". */
export function brandName(): string {
  return readMetaContent("paperclip-brand-name") ?? DEFAULT_BRAND_NAME;
}

/** True when the operator configured a product name other than the default. */
export function hasCustomBrandName(): boolean {
  return brandName() !== DEFAULT_BRAND_NAME;
}

/** URL of the operator's logo, replacing the Paperclip lockup; null by default. */
export function brandLogoUrl(): string | null {
  return readMetaContent("paperclip-brand-logo-url");
}
