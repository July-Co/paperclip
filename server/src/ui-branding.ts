const FAVICON_BLOCK_START = "<!-- PAPERCLIP_FAVICON_START -->";
const FAVICON_BLOCK_END = "<!-- PAPERCLIP_FAVICON_END -->";
const RUNTIME_BRANDING_BLOCK_START = "<!-- PAPERCLIP_RUNTIME_BRANDING_START -->";
const RUNTIME_BRANDING_BLOCK_END = "<!-- PAPERCLIP_RUNTIME_BRANDING_END -->";

const DEFAULT_FAVICON_LINKS = [
  '<link rel="icon" href="/favicon.ico" sizes="48x48" />',
  '<link rel="icon" href="/favicon.svg" type="image/svg+xml" />',
  '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />',
  '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />',
].join("\n");

export type WorktreeUiBranding = {
  enabled: boolean;
  name: string | null;
  color: string | null;
  textColor: string | null;
  faviconHref: string | null;
  /**
   * Runtime instance id for this worktree preview. Surfaced to the client so
   * the experimental "Run tasks in this worktree" card can fail closed when a
   * copied settings row was armed in a different instance. Null outside a
   * worktree or when the runtime id is unset.
   */
  instanceId: string | null;
};

function isTruthyEnvValue(value: string | undefined): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on";
}

function nonEmpty(value: string | undefined): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

function normalizeHexColor(value: string | undefined): string | null {
  const raw = nonEmpty(value);
  if (!raw) return null;
  const hex = raw.startsWith("#") ? raw.slice(1) : raw;
  if (/^[0-9a-fA-F]{3}$/.test(hex)) {
    return `#${hex.split("").map((char) => `${char}${char}`).join("").toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(hex)) {
    return `#${hex.toLowerCase()}`;
  }
  return null;
}

function hslComponentToHex(n: number): string {
  return Math.round(Math.max(0, Math.min(255, n)))
    .toString(16)
    .padStart(2, "0");
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const s = Math.max(0, Math.min(100, saturation)) / 100;
  const l = Math.max(0, Math.min(100, lightness)) / 100;
  const c = (1 - Math.abs((2 * l) - 1)) * s;
  const h = ((hue % 360) + 360) % 360;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - (c / 2);

  let r = 0;
  let g = 0;
  let b = 0;

  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  return `#${hslComponentToHex((r + m) * 255)}${hslComponentToHex((g + m) * 255)}${hslComponentToHex((b + m) * 255)}`;
}

function deriveColorFromSeed(seed: string): string {
  let hash = 0;
  for (const char of seed) {
    hash = ((hash * 33) + char.charCodeAt(0)) >>> 0;
  }
  return hslToHex(hash % 360, 68, 56);
}

function hexToRgb(color: string): { r: number; g: number; b: number } {
  const normalized = normalizeHexColor(color) ?? "#000000";
  return {
    r: Number.parseInt(normalized.slice(1, 3), 16),
    g: Number.parseInt(normalized.slice(3, 5), 16),
    b: Number.parseInt(normalized.slice(5, 7), 16),
  };
}

function relativeLuminanceChannel(value: number): number {
  const normalized = value / 255;
  return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(color: string): number {
  const { r, g, b } = hexToRgb(color);
  return (
    (0.2126 * relativeLuminanceChannel(r)) +
    (0.7152 * relativeLuminanceChannel(g)) +
    (0.0722 * relativeLuminanceChannel(b))
  );
}

function pickReadableTextColor(background: string): string {
  const backgroundLuminance = relativeLuminance(background);
  const whiteContrast = 1.05 / (backgroundLuminance + 0.05);
  const blackContrast = (backgroundLuminance + 0.05) / 0.05;
  return whiteContrast >= blackContrast ? "#f8fafc" : "#111827";
}

function escapeHtmlAttribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function createFaviconDataUrl(background: string, foreground: string): string {
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">',
    `<rect width="24" height="24" rx="6" fill="${background}"/>`,
    `<path stroke="${foreground}" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.15" d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551"/>`,
    "</svg>",
  ].join("");
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function isWorktreeUiBrandingEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return isTruthyEnvValue(env.PAPERCLIP_IN_WORKTREE);
}

export function getWorktreeUiBranding(env: NodeJS.ProcessEnv = process.env): WorktreeUiBranding {
  if (!isWorktreeUiBrandingEnabled(env)) {
    return {
      enabled: false,
      name: null,
      color: null,
      textColor: null,
      faviconHref: null,
      instanceId: null,
    };
  }

  const name = nonEmpty(env.PAPERCLIP_WORKTREE_NAME) ?? nonEmpty(env.PAPERCLIP_INSTANCE_ID) ?? "worktree";
  const color = normalizeHexColor(env.PAPERCLIP_WORKTREE_COLOR) ?? deriveColorFromSeed(name);
  const textColor = pickReadableTextColor(color);

  return {
    enabled: true,
    name,
    color,
    textColor,
    faviconHref: createFaviconDataUrl(color, textColor),
    instanceId: nonEmpty(env.PAPERCLIP_INSTANCE_ID),
  };
}

export function renderFaviconLinks(branding: WorktreeUiBranding): string {
  if (!branding.enabled || !branding.faviconHref) return DEFAULT_FAVICON_LINKS;

  const href = escapeHtmlAttribute(branding.faviconHref);
  return [
    `<link rel="icon" href="${href}" type="image/svg+xml" sizes="any" />`,
    `<link rel="shortcut icon" href="${href}" type="image/svg+xml" />`,
  ].join("\n");
}

export function renderRuntimeBrandingMeta(branding: WorktreeUiBranding): string {
  if (!branding.enabled || !branding.name || !branding.color || !branding.textColor) return "";

  const tags = [
    '<meta name="paperclip-worktree-enabled" content="true" />',
    `<meta name="paperclip-worktree-name" content="${escapeHtmlAttribute(branding.name)}" />`,
    `<meta name="paperclip-worktree-color" content="${escapeHtmlAttribute(branding.color)}" />`,
    `<meta name="paperclip-worktree-text-color" content="${escapeHtmlAttribute(branding.textColor)}" />`,
  ];
  if (branding.instanceId) {
    tags.push(`<meta name="paperclip-instance-id" content="${escapeHtmlAttribute(branding.instanceId)}" />`);
  }
  return tags.join("\n");
}

function replaceMarkedBlock(html: string, startMarker: string, endMarker: string, content: string): string {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker);
  if (start === -1 || end === -1 || end < start) return html;

  const before = html.slice(0, start + startMarker.length);
  const after = html.slice(end);
  const indentedContent = content
    ? `\n${content
      .split("\n")
      .map((line) => `    ${line}`)
      .join("\n")}\n    `
    : "\n    ";
  return `${before}${indentedContent}${after}`;
}

/**
 * Operator-configurable product branding (name, logo, favicon, primary colour),
 * read from PAPERCLIP_BRAND_* environment variables. Every field is null when
 * its variable is unset or invalid, and the served UI is then exactly the
 * upstream "Paperclip" UI.
 */
export const DEFAULT_PRODUCT_NAME = "Paperclip";

/**
 * Navigation mode, from PAPERCLIP_NAV_MODE. `simple` swaps the app shell's
 * navigation for the short, opinionated one in ui/src/lib/simple-nav.ts; any
 * other value (or none) keeps upstream's navigation.
 */
export type ProductNavMode = "simple";

/**
 * PAPERCLIP_MEMBER_SCOPE=strict (server/src/middleware/july-member-scope.ts),
 * told to the UI so it can leave out what the server will refuse an
 * operator or viewer. Any other value (or none): upstream's role checks.
 */
export type ProductMemberScope = "strict";

export type ProductBranding = {
  name: string | null;
  logoUrl: string | null;
  faviconUrl: string | null;
  primaryColor: string | null;
  primaryTextColor: string | null;
  navMode: ProductNavMode | null;
  memberScope: ProductMemberScope | null;
  /** What the UI calls a company (PAPERCLIP_BRAND_COMPANY_NOUN, e.g. "Department"), and its plural. */
  companyNoun: string | null;
  companyNounPlural: string | null;
};

/** "Department" -> "Departments", "Agency" -> "Agencies", "Branch" -> "Branches". */
export function pluralizeNoun(noun: string): string {
  if (/[^aeiou]y$/i.test(noun)) return `${noun.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(noun)) return `${noun}es`;
  return `${noun}s`;
}

function normalizeNavMode(value: string | undefined): ProductNavMode | null {
  return nonEmpty(value)?.toLowerCase() === "simple" ? "simple" : null;
}

function normalizeMemberScope(value: string | undefined): ProductMemberScope | null {
  return nonEmpty(value)?.toLowerCase() === "strict" ? "strict" : null;
}

function normalizeAssetUrl(value: string | undefined): string | null {
  const raw = nonEmpty(value);
  if (!raw) return null;
  // Root-relative paths, absolute http(s) URLs and inline images only; this
  // keeps `javascript:` and other schemes out of href/src attributes.
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  if (/^data:image\//i.test(raw)) return raw;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? raw : null;
  } catch {
    return null;
  }
}

export function getProductBranding(env: NodeJS.ProcessEnv = process.env): ProductBranding {
  const name = nonEmpty(env.PAPERCLIP_BRAND_NAME);
  const primaryColor = normalizeHexColor(env.PAPERCLIP_BRAND_PRIMARY_COLOR);
  return {
    name: name && name !== DEFAULT_PRODUCT_NAME ? name : null,
    logoUrl: normalizeAssetUrl(env.PAPERCLIP_BRAND_LOGO_URL),
    faviconUrl: normalizeAssetUrl(env.PAPERCLIP_BRAND_FAVICON_URL),
    primaryColor,
    primaryTextColor: primaryColor ? pickReadableTextColor(primaryColor) : null,
    navMode: normalizeNavMode(env.PAPERCLIP_NAV_MODE),
    memberScope: normalizeMemberScope(env.PAPERCLIP_MEMBER_SCOPE),
    ...companyNouns(env),
  };
}

function companyNouns(env: NodeJS.ProcessEnv): Pick<ProductBranding, "companyNoun" | "companyNounPlural"> {
  const noun = nonEmpty(env.PAPERCLIP_BRAND_COMPANY_NOUN)?.slice(0, 40) ?? null;
  if (!noun) return { companyNoun: null, companyNounPlural: null };
  return { companyNoun: noun, companyNounPlural: nonEmpty(env.PAPERCLIP_BRAND_COMPANY_NOUN_PLURAL)?.slice(0, 40) ?? pluralizeNoun(noun) };
}

export function isProductBrandingCustomized(branding: ProductBranding): boolean {
  return Boolean(
    branding.name || branding.logoUrl || branding.faviconUrl || branding.primaryColor || branding.navMode || branding.memberScope || branding.companyNoun,
  );
}

export function renderProductFaviconLinks(branding: ProductBranding): string | null {
  if (!branding.faviconUrl) return null;
  const href = escapeHtmlAttribute(branding.faviconUrl);
  return [
    `<link rel="icon" href="${href}" />`,
    `<link rel="shortcut icon" href="${href}" />`,
  ].join("\n");
}

/**
 * Head tags for the runtime branding block: meta tags the UI reads through
 * ui/src/lib/product-branding.ts, link-preview (Open Graph) text, and a
 * stylesheet that overrides the primary colour tokens of ui/src/index.css.
 * The selectors are more specific than `:root` and `.dark`, so the override
 * wins in both themes whatever order the stylesheets load in.
 */
export function renderProductBrandingHead(branding: ProductBranding): string {
  const tags: string[] = [];
  if (branding.name) {
    const name = escapeHtmlAttribute(branding.name);
    tags.push(
      `<meta name="paperclip-brand-name" content="${name}" />`,
      `<meta name="application-name" content="${name}" />`,
      `<meta property="og:site_name" content="${name}" />`,
      `<meta property="og:title" content="${name}" />`,
    );
  }
  if (branding.logoUrl) {
    tags.push(`<meta name="paperclip-brand-logo-url" content="${escapeHtmlAttribute(branding.logoUrl)}" />`);
  }
  if (branding.primaryColor && branding.primaryTextColor) {
    tags.push(
      `<meta name="paperclip-brand-primary-color" content="${branding.primaryColor}" />`,
      [
        '<style id="paperclip-brand-theme">',
        `html:root, html.dark { --primary: ${branding.primaryColor}; --primary-foreground: ${branding.primaryTextColor};`,
        ` --sidebar-primary: ${branding.primaryColor}; --sidebar-primary-foreground: ${branding.primaryTextColor}; }`,
        "</style>",
      ].join(""),
    );
  }
  if (branding.navMode) {
    tags.push(`<meta name="paperclip-nav-mode" content="${branding.navMode}" />`);
  }
  if (branding.memberScope) {
    tags.push(`<meta name="paperclip-member-scope" content="${branding.memberScope}" />`);
  }
  if (branding.companyNoun && branding.companyNounPlural) {
    tags.push(
      `<meta name="paperclip-brand-company-noun" content="${escapeHtmlAttribute(branding.companyNoun)}" />`,
      `<meta name="paperclip-brand-company-noun-plural" content="${escapeHtmlAttribute(branding.companyNounPlural)}" />`,
    );
  }
  return tags.join("\n");
}

function toInlineScriptString(value: string): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e");
}

// Exact upstream strings in ui/index.html that carry the product name, each
// with the escaping its position needs (HTML for markup, JSON for the inline
// startup script's string literals).
const PRODUCT_NAME_HTML_REPLACEMENTS: Array<[string, (name: string) => string]> = [
  ["<title>Paperclip</title>", (name) => `<title>${escapeHtmlAttribute(name)}</title>`],
  [
    '<meta name="apple-mobile-web-app-title" content="Paperclip" />',
    (name) => `<meta name="apple-mobile-web-app-title" content="${escapeHtmlAttribute(name)}" />`,
  ],
  ['"Paperclip couldn’t start"', (name) => toInlineScriptString(`${name} couldn’t start`)],
  ['"Paperclip is taking longer to load"', (name) => toInlineScriptString(`${name} is taking longer to load`)],
  [">Paperclip couldn’t start<", (name) => `>${escapeHtmlAttribute(name)} couldn’t start<`],
];

function applyProductNameToHtml(html: string, branding: ProductBranding): string {
  const name = branding.name;
  if (!name) return html;
  return PRODUCT_NAME_HTML_REPLACEMENTS.reduce(
    (current, [needle, replace]) => current.replaceAll(needle, replace(name)),
    html,
  );
}

/**
 * Rewrites ui/public/site.webmanifest for a custom product name. Returns null
 * when no name is configured, so the caller serves the file unchanged.
 */
export function applyProductBrandingToManifest(
  manifestJson: string,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const branding = getProductBranding(env);
  if (!branding.name) return null;
  const manifest = JSON.parse(manifestJson) as Record<string, unknown>;
  manifest.name = branding.name;
  manifest.short_name = branding.name;
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

export function applyUiBranding(html: string, env: NodeJS.ProcessEnv = process.env): string {
  const branding = getWorktreeUiBranding(env);
  const product = getProductBranding(env);
  // A worktree preview keeps its generated favicon so previews stay
  // distinguishable from the deployment they were copied from.
  const faviconLinks = branding.enabled
    ? renderFaviconLinks(branding)
    : (renderProductFaviconLinks(product) ?? renderFaviconLinks(branding));
  const withFavicon = replaceMarkedBlock(html, FAVICON_BLOCK_START, FAVICON_BLOCK_END, faviconLinks);
  const runtimeHead = [renderRuntimeBrandingMeta(branding), renderProductBrandingHead(product)]
    .filter(Boolean)
    .join("\n");
  return applyProductNameToHtml(
    replaceMarkedBlock(withFavicon, RUNTIME_BRANDING_BLOCK_START, RUNTIME_BRANDING_BLOCK_END, runtimeHead),
    product,
  );
}
