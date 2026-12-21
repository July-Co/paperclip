import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readBrandedSiteManifest } from "../static-index-html.js";
import {
  applyProductBrandingToManifest,
  applyUiBranding,
  getProductBranding,
  getWorktreeUiBranding,
  isProductBrandingCustomized,
  isWorktreeUiBrandingEnabled,
  renderFaviconLinks,
  renderProductBrandingHead,
  renderRuntimeBrandingMeta,
} from "../ui-branding.js";

const TEMPLATE = `<!doctype html>
<head>
    <!-- PAPERCLIP_RUNTIME_BRANDING_START -->
    <!-- PAPERCLIP_RUNTIME_BRANDING_END -->
    <!-- PAPERCLIP_FAVICON_START -->
    <link rel="icon" href="/favicon.ico" sizes="48x48" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
    <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />
    <!-- PAPERCLIP_FAVICON_END -->
</head>`;

describe("ui branding", () => {
  it("detects worktree mode from PAPERCLIP_IN_WORKTREE", () => {
    expect(isWorktreeUiBrandingEnabled({ PAPERCLIP_IN_WORKTREE: "true" })).toBe(true);
    expect(isWorktreeUiBrandingEnabled({ PAPERCLIP_IN_WORKTREE: "1" })).toBe(true);
    expect(isWorktreeUiBrandingEnabled({ PAPERCLIP_IN_WORKTREE: "false" })).toBe(false);
  });

  it("resolves name, color, and text color for worktree branding", () => {
    const branding = getWorktreeUiBranding({
      PAPERCLIP_IN_WORKTREE: "true",
      PAPERCLIP_WORKTREE_NAME: "paperclip-pr-432",
      PAPERCLIP_WORKTREE_COLOR: "#4f86f7",
    });

    expect(branding.enabled).toBe(true);
    expect(branding.name).toBe("paperclip-pr-432");
    expect(branding.color).toBe("#4f86f7");
    expect(branding.textColor).toMatch(/^#[0-9a-f]{6}$/);
    expect(branding.faviconHref).toContain("data:image/svg+xml,");
  });

  it("renders a dynamic worktree favicon when enabled", () => {
    const links = renderFaviconLinks(
      getWorktreeUiBranding({
        PAPERCLIP_IN_WORKTREE: "true",
        PAPERCLIP_WORKTREE_NAME: "paperclip-pr-432",
        PAPERCLIP_WORKTREE_COLOR: "#4f86f7",
      }),
    );
    expect(links).toContain("data:image/svg+xml,");
    expect(links).toContain('rel="shortcut icon"');
  });

  it("renders runtime branding metadata for the ui", () => {
    const meta = renderRuntimeBrandingMeta(
      getWorktreeUiBranding({
        PAPERCLIP_IN_WORKTREE: "true",
        PAPERCLIP_WORKTREE_NAME: "paperclip-pr-432",
        PAPERCLIP_WORKTREE_COLOR: "#4f86f7",
      }),
    );
    expect(meta).toContain('name="paperclip-worktree-name"');
    expect(meta).toContain('content="paperclip-pr-432"');
    expect(meta).toContain('name="paperclip-worktree-color"');
  });

  it("surfaces the runtime instance id so the UI can fail closed on copied rows", () => {
    const branding = getWorktreeUiBranding({
      PAPERCLIP_IN_WORKTREE: "true",
      PAPERCLIP_WORKTREE_NAME: "paperclip-pr-432",
      PAPERCLIP_WORKTREE_COLOR: "#4f86f7",
      PAPERCLIP_INSTANCE_ID: "inst-abc123",
    });
    expect(branding.instanceId).toBe("inst-abc123");

    const meta = renderRuntimeBrandingMeta(branding);
    expect(meta).toContain('name="paperclip-instance-id"');
    expect(meta).toContain('content="inst-abc123"');
  });

  it("omits the instance-id meta when the runtime id is unset", () => {
    const branding = getWorktreeUiBranding({
      PAPERCLIP_IN_WORKTREE: "true",
      PAPERCLIP_WORKTREE_NAME: "paperclip-pr-432",
      PAPERCLIP_WORKTREE_COLOR: "#4f86f7",
    });
    expect(branding.instanceId).toBeNull();
    expect(renderRuntimeBrandingMeta(branding)).not.toContain('name="paperclip-instance-id"');
  });

  it("rewrites the favicon and runtime branding blocks for worktree instances only", () => {
    const branded = applyUiBranding(TEMPLATE, {
      PAPERCLIP_IN_WORKTREE: "true",
      PAPERCLIP_WORKTREE_NAME: "paperclip-pr-432",
      PAPERCLIP_WORKTREE_COLOR: "#4f86f7",
    });
    expect(branded).toContain("data:image/svg+xml,");
    expect(branded).toContain('name="paperclip-worktree-name"');
    expect(branded).not.toContain('href="/favicon.svg"');

    const defaultHtml = applyUiBranding(TEMPLATE, {});
    expect(defaultHtml).toContain('href="/favicon.svg"');
    expect(defaultHtml).not.toContain('name="paperclip-worktree-name"');
  });
});

const PRODUCT_TEMPLATE = `<!doctype html>
<head>
    <meta name="apple-mobile-web-app-title" content="Paperclip" />
    <title>Paperclip</title>
    <!-- PAPERCLIP_RUNTIME_BRANDING_START -->
    <!-- PAPERCLIP_RUNTIME_BRANDING_END -->
    <!-- PAPERCLIP_FAVICON_START -->
    <link rel="icon" href="/favicon.ico" sizes="48x48" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
    <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />
    <!-- PAPERCLIP_FAVICON_END -->
</head>
<body>
    <h1 id="paperclip-startup-title" class="text-lg font-semibold">Paperclip couldn’t start</h1>
    <script>
      title.textContent = "Paperclip couldn’t start";
      title.textContent = "Paperclip is taking longer to load";
    </script>
</body>`;

const MANIFEST = `${JSON.stringify({ id: "/", name: "Paperclip", short_name: "Paperclip", theme_color: "#18181b" }, null, 2)}\n`;

describe("product branding", () => {
  it("leaves every field unset by default, and treats the upstream name as the default", () => {
    const empty = getProductBranding({});
    expect(empty).toEqual({
      name: null,
      logoUrl: null,
      faviconUrl: null,
      primaryColor: null,
      primaryTextColor: null,
      navMode: null,
      memberScope: null,
      companyNoun: null,
      companyNounPlural: null,
    });
    expect(isProductBrandingCustomized(empty)).toBe(false);
    expect(getProductBranding({ PAPERCLIP_BRAND_NAME: "  Paperclip " }).name).toBeNull();
    expect(getProductBranding({ PAPERCLIP_BRAND_NAME: "   " }).name).toBeNull();
  });

  it("reproduces the upstream HTML byte for byte when nothing is configured", () => {
    expect(applyUiBranding(PRODUCT_TEMPLATE, {})).toBe(applyUiBranding(PRODUCT_TEMPLATE, {
      PAPERCLIP_BRAND_NAME: "Paperclip",
      PAPERCLIP_BRAND_PRIMARY_COLOR: "not-a-colour",
      PAPERCLIP_BRAND_LOGO_URL: "javascript:alert(1)",
      PAPERCLIP_NAV_MODE: "upstream",
      PAPERCLIP_MEMBER_SCOPE: "standard",
      PAPERCLIP_BRAND_COMPANY_NOUN: "  ",
    }));
    const html = applyUiBranding(PRODUCT_TEMPLATE, {});
    expect(html).toContain("<title>Paperclip</title>");
    expect(html).toContain('href="/favicon.svg"');
    expect(html).not.toContain("paperclip-brand");
    expect(html).not.toContain("og:");
  });

  it("normalizes the primary colour and picks a readable foreground", () => {
    expect(getProductBranding({ PAPERCLIP_BRAND_PRIMARY_COLOR: "F60" })).toMatchObject({
      primaryColor: "#ff6600",
      primaryTextColor: "#111827",
    });
    expect(getProductBranding({ PAPERCLIP_BRAND_PRIMARY_COLOR: "#1e3a8a" }).primaryTextColor).toBe("#f8fafc");
    expect(getProductBranding({ PAPERCLIP_BRAND_PRIMARY_COLOR: "blue" }).primaryColor).toBeNull();
  });

  it("accepts only http(s), root-relative and inline image asset URLs", () => {
    const accepted = ["https://cdn.example.com/logo.svg", "http://localhost/logo.png", "/brand/logo.svg", "data:image/svg+xml,%3Csvg%3E"];
    for (const url of accepted) {
      expect(getProductBranding({ PAPERCLIP_BRAND_LOGO_URL: url }).logoUrl).toBe(url);
    }
    for (const url of ["javascript:alert(1)", "//evil.example/logo.svg", "ftp://example.com/x.png", "data:text/html,<b>"]) {
      expect(getProductBranding({ PAPERCLIP_BRAND_FAVICON_URL: url }).faviconUrl).toBeNull();
    }
  });

  it("brands the title, startup notice, favicon, metadata and colour tokens", () => {
    const html = applyUiBranding(PRODUCT_TEMPLATE, {
      PAPERCLIP_BRAND_NAME: "Acme Ops",
      PAPERCLIP_BRAND_LOGO_URL: "https://cdn.example.com/acme.svg",
      PAPERCLIP_BRAND_FAVICON_URL: "/acme.ico",
      PAPERCLIP_BRAND_PRIMARY_COLOR: "#1e3a8a",
    });
    expect(html).toContain("<title>Acme Ops</title>");
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="Acme Ops" />');
    expect(html).toContain(">Acme Ops couldn’t start</h1>");
    expect(html).toContain('title.textContent = "Acme Ops couldn’t start";');
    expect(html).toContain('title.textContent = "Acme Ops is taking longer to load";');
    expect(html).not.toContain("Paperclip couldn’t start");
    expect(html).toContain('<link rel="icon" href="/acme.ico" />');
    expect(html).not.toContain('href="/favicon.svg"');
    expect(html).toContain('<meta name="paperclip-brand-name" content="Acme Ops" />');
    expect(html).toContain('<meta property="og:site_name" content="Acme Ops" />');
    expect(html).toContain('<meta property="og:title" content="Acme Ops" />');
    expect(html).toContain('<meta name="paperclip-brand-logo-url" content="https://cdn.example.com/acme.svg" />');
    expect(html).toContain("html:root, html.dark { --primary: #1e3a8a; --primary-foreground: #f8fafc;");
    expect(html).toContain("--sidebar-primary: #1e3a8a;");
  });

  it("escapes the name for markup and for the inline startup script", () => {
    const html = applyUiBranding(PRODUCT_TEMPLATE, { PAPERCLIP_BRAND_NAME: `A"<b>&</script>` });
    expect(html).toContain("<title>A&quot;&lt;b&gt;&amp;&lt;/script&gt;</title>");
    expect(html).toContain('content="A&quot;&lt;b&gt;&amp;&lt;/script&gt;"');
    expect(html).toContain(String.raw`title.textContent = "A\"\u003cb\u003e&\u003c/script\u003e couldn’t start";`);
    expect(html).not.toContain("<b>");
    expect(html.match(/<\/script>/g)).toHaveLength(1);
  });

  it("keeps the generated worktree favicon ahead of a configured brand favicon", () => {
    const html = applyUiBranding(PRODUCT_TEMPLATE, {
      PAPERCLIP_IN_WORKTREE: "true",
      PAPERCLIP_WORKTREE_NAME: "paperclip-pr-432",
      PAPERCLIP_WORKTREE_COLOR: "#4f86f7",
      PAPERCLIP_BRAND_NAME: "Acme Ops",
      PAPERCLIP_BRAND_FAVICON_URL: "/acme.ico",
    });
    expect(html).toContain("data:image/svg+xml,");
    expect(html).not.toContain('href="/acme.ico"');
    expect(html).toContain('name="paperclip-worktree-name"');
    expect(html).toContain('name="paperclip-brand-name"');
  });

  it("selects the simple navigation only for PAPERCLIP_NAV_MODE=simple", () => {
    expect(getProductBranding({ PAPERCLIP_NAV_MODE: " Simple " }).navMode).toBe("simple");
    for (const value of [undefined, "", "upstream", "classic", "simple-ish"]) {
      expect(getProductBranding({ PAPERCLIP_NAV_MODE: value }).navMode).toBeNull();
    }
    const html = applyUiBranding(PRODUCT_TEMPLATE, { PAPERCLIP_NAV_MODE: "simple" });
    expect(html).toContain('<meta name="paperclip-nav-mode" content="simple" />');
    // Nav mode alone leaves the product name, title and favicon upstream's.
    expect(html).toContain("<title>Paperclip</title>");
    expect(html).toContain('href="/favicon.svg"');
    expect(html).not.toContain("paperclip-brand");
    expect(isProductBrandingCustomized(getProductBranding({ PAPERCLIP_NAV_MODE: "simple" }))).toBe(true);
  });

  it("tells the UI about PAPERCLIP_MEMBER_SCOPE=strict and nothing else", () => {
    expect(getProductBranding({ PAPERCLIP_MEMBER_SCOPE: " Strict " }).memberScope).toBe("strict");
    for (const value of [undefined, "", "standard", "strictish"]) {
      expect(getProductBranding({ PAPERCLIP_MEMBER_SCOPE: value }).memberScope).toBeNull();
    }
    const html = applyUiBranding(PRODUCT_TEMPLATE, { PAPERCLIP_MEMBER_SCOPE: "strict" });
    expect(html).toContain('<meta name="paperclip-member-scope" content="strict" />');
    expect(html).toContain("<title>Paperclip</title>");
    expect(html).not.toContain("paperclip-brand");
    expect(isProductBrandingCustomized(getProductBranding({ PAPERCLIP_MEMBER_SCOPE: "strict" }))).toBe(true);
  });

  it("names companies with PAPERCLIP_BRAND_COMPANY_NOUN, deriving the plural unless given", () => {
    expect(getProductBranding({ PAPERCLIP_BRAND_COMPANY_NOUN: " Department " })).toMatchObject({
      companyNoun: "Department", companyNounPlural: "Departments",
    });
    expect(getProductBranding({ PAPERCLIP_BRAND_COMPANY_NOUN: "Agency" }).companyNounPlural).toBe("Agencies");
    expect(getProductBranding({ PAPERCLIP_BRAND_COMPANY_NOUN: "Branch" }).companyNounPlural).toBe("Branches");
    expect(getProductBranding({ PAPERCLIP_BRAND_COMPANY_NOUN: "Team", PAPERCLIP_BRAND_COMPANY_NOUN_PLURAL: "Crews" }).companyNounPlural).toBe("Crews");
    expect(getProductBranding({ PAPERCLIP_BRAND_COMPANY_NOUN_PLURAL: "Crews" })).toMatchObject({ companyNoun: null, companyNounPlural: null });
    const html = applyUiBranding(PRODUCT_TEMPLATE, { PAPERCLIP_BRAND_COMPANY_NOUN: "Dept <x>" });
    expect(html).toContain('<meta name="paperclip-brand-company-noun" content="Dept &lt;x&gt;" />');
    expect(html).toContain('<meta name="paperclip-brand-company-noun-plural" content="Dept &lt;x&gt;s" />');
    expect(html).toContain("<title>Paperclip</title>");
  });

  it("renders no head tags for default branding", () => {
    expect(renderProductBrandingHead(getProductBranding({}))).toBe("");
  });

  it("rewrites the web manifest name only when a custom name is configured", () => {
    expect(applyProductBrandingToManifest(MANIFEST, {})).toBeNull();
    const branded = applyProductBrandingToManifest(MANIFEST, { PAPERCLIP_BRAND_NAME: "Acme Ops" });
    expect(JSON.parse(branded ?? "{}")).toEqual({
      id: "/",
      name: "Acme Ops",
      short_name: "Acme Ops",
      theme_color: "#18181b",
    });
  });

  it("brands the real ui/public/site.webmanifest and falls through when unbranded", () => {
    const uiPublic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../ui/public");
    expect(readBrandedSiteManifest(uiPublic, {})).toBeNull();
    const branded = JSON.parse(readBrandedSiteManifest(uiPublic, { PAPERCLIP_BRAND_NAME: "Acme Ops" }) ?? "{}");
    expect(branded.name).toBe("Acme Ops");
    expect(branded.short_name).toBe("Acme Ops");
    expect(branded.icons).toHaveLength(3);
    expect(readBrandedSiteManifest(path.join(uiPublic, "missing"), { PAPERCLIP_BRAND_NAME: "Acme Ops" })).toBeNull();
  });
});
