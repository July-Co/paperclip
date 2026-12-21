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

/**
 * Navigation mode chosen by the operator (PAPERCLIP_NAV_MODE on the server).
 * "upstream" unless the server injected `paperclip-nav-mode=simple`; see
 * ui/src/lib/simple-nav.ts for what the simple navigation shows.
 */
export type NavMode = "upstream" | "simple";

export function navMode(): NavMode {
  return readMetaContent("paperclip-nav-mode") === "simple" ? "simple" : "upstream";
}

/**
 * Member scope chosen by the operator (PAPERCLIP_MEMBER_SCOPE on the server).
 * "strict" when the server injected `paperclip-member-scope=strict`: it then
 * refuses company administration to operators and viewers, and the UI leaves
 * those controls out for them (ui/src/lib/member-scope.ts). "upstream"
 * otherwise.
 */
export type MemberScope = "upstream" | "strict";

export function memberScope(): MemberScope {
  return readMetaContent("paperclip-member-scope") === "strict" ? "strict" : "upstream";
}

/**
 * What the UI calls a company (PAPERCLIP_BRAND_COMPANY_NOUN on the server,
 * e.g. "Department"; the plural from PAPERCLIP_BRAND_COMPANY_NOUN_PLURAL or
 * derived by the server). Each call site passes the word it shows today, so
 * with no noun configured nothing changes. The configured word takes the
 * fallback's case: "organization" -> "department", "Organization" ->
 * "Department". Display text only; identifiers and API fields keep "company".
 */
export function companyNoun(fallback: string): string {
  return matchCase(readMetaContent("paperclip-brand-company-noun"), fallback);
}

export function companyNounPlural(fallback: string): string {
  return matchCase(readMetaContent("paperclip-brand-company-noun-plural"), fallback);
}

export function hasCustomCompanyNoun(): boolean {
  return readMetaContent("paperclip-brand-company-noun") !== null;
}

function matchCase(word: string | null, fallback: string): string {
  if (!word) return fallback;
  if (fallback === fallback.toLowerCase()) return word.toLowerCase();
  if (fallback === fallback.toUpperCase() && fallback.length > 1) return word.toUpperCase();
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** "an organization", "a department". */
export function withIndefiniteArticle(word: string): string {
  return `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;
}
