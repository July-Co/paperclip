// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { PaperclipLockup } from "../components/PaperclipLockup";
import { EmptyState } from "../components/EmptyState";
import { PaperclipLoading } from "../components/AnimatedPaperclipIcon";
import { buildDocumentTitle } from "../context/BreadcrumbContext";
import {
  brandLogoUrl,
  brandName,
  companyNoun,
  companyNounPlural,
  DEFAULT_BRAND_NAME,
  hasCustomBrandName,
  hasCustomCompanyNoun,
  withIndefiniteArticle,
} from "./product-branding";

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

  it("keeps each call site's own word for a company until a noun is configured", () => {
    expect(hasCustomCompanyNoun()).toBe(false);
    expect(companyNoun("organization")).toBe("organization");
    expect(companyNounPlural("Organizations")).toBe("Organizations");
    expect(companyNoun("Company")).toBe("Company");
    expect(withIndefiniteArticle(companyNoun("organization"))).toBe("an organization");
  });

  it("uses the configured noun in the fallback's case", () => {
    setMeta("paperclip-brand-company-noun", "Department");
    setMeta("paperclip-brand-company-noun-plural", "Departments");
    expect(hasCustomCompanyNoun()).toBe(true);
    expect(companyNoun("organization")).toBe("department");
    expect(companyNoun("Organization")).toBe("Department");
    expect(companyNoun("Company")).toBe("Department");
    expect(companyNounPlural("organizations")).toBe("departments");
    expect(companyNounPlural("Organizations")).toBe("Departments");
    expect(withIndefiniteArticle(companyNoun("organization"))).toBe("a department");
  });

  it("shows the Paperclip mark in empty states and loading only when unbranded", () => {
    const empty = () => renderToStaticMarkup(<EmptyState message="You're caught up." />);
    const loading = () => renderToStaticMarkup(<PaperclipLoading />);
    expect(empty()).toContain("empty-state-logo");
    expect(loading()).toContain("paperclip-thinking-icon");

    setMeta("paperclip-brand-name", "Acme Ops");
    expect(empty()).not.toContain("empty-state-logo");
    expect(empty()).not.toContain("<img");
    expect(loading()).not.toContain("paperclip-thinking-icon");
    expect(loading()).toContain("brand-neutral-spinner");

    setMeta("paperclip-brand-logo-url", "/brand/acme.svg");
    expect(empty()).toContain('src="/brand/acme.svg"');
  });
});
