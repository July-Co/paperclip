// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { PaperclipLockup } from "../components/PaperclipLockup";
import { buildDocumentTitle } from "../context/BreadcrumbContext";
import { brandLogoUrl, brandName, DEFAULT_BRAND_NAME, hasCustomBrandName } from "./product-branding";

function setMeta(name: string, content: string) {
  const meta = document.createElement("meta");
  meta.setAttribute("name", name);
  meta.setAttribute("content", content);
  document.head.appendChild(meta);
}

describe("product branding", () => {
  afterEach(() => {
    document.head.querySelectorAll('meta[name^="paperclip-brand-"]').forEach((meta) => meta.remove());
  });

  it("defaults to the upstream name and lockup when the server injects nothing", () => {
    expect(brandName()).toBe(DEFAULT_BRAND_NAME);
    expect(hasCustomBrandName()).toBe(false);
    expect(brandLogoUrl()).toBeNull();
    expect(buildDocumentTitle([{ label: "Inbox" }])).toBe("Inbox • Paperclip");
    const markup = renderToStaticMarkup(<PaperclipLockup className="h-5 w-auto" />);
    expect(markup).toContain("<svg");
    expect(markup).toContain('aria-label="Paperclip"');
  });

  it("reads the configured name into the title and a text lockup", () => {
    setMeta("paperclip-brand-name", "Acme Ops");
    expect(brandName()).toBe("Acme Ops");
    expect(hasCustomBrandName()).toBe(true);
    expect(buildDocumentTitle([{ label: "Inbox" }], "Acme")).toBe("Inbox • Acme • Acme Ops");
    const markup = renderToStaticMarkup(<PaperclipLockup className="h-5 w-auto" />);
    expect(markup).not.toContain("<svg");
    expect(markup).toContain(">Acme Ops</span>");
  });

  it("renders the configured logo in place of the lockup", () => {
    setMeta("paperclip-brand-name", "Acme Ops");
    setMeta("paperclip-brand-logo-url", "https://cdn.example.com/acme.svg");
    const markup = renderToStaticMarkup(<PaperclipLockup className="h-5 w-auto" />);
    expect(markup).toContain('src="https://cdn.example.com/acme.svg"');
    expect(markup).toContain('alt="Acme Ops"');
    expect(markup).toContain("h-5 w-auto");
  });
});
