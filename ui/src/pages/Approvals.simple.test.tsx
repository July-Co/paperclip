// @vitest-environment jsdom

import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Approvals } from "./Approvals";

// July fork: once a plugin page is called "Approvals", Paperclip's own page takes its Admin row's name.

const mockSetBreadcrumbs = vi.fn();
let mockSlots: Array<{ type: string; id: string; pluginKey: string; displayName: string; routePath?: string }> = [];

vi.mock("../context/CompanyContext", () => ({
  useCompany: () => ({ selectedCompanyId: "company-1", selectedCompany: { id: "company-1", issuePrefix: "PAP" } }),
}));
vi.mock("@/context/CompanyContext", () => ({
  useCompany: () => ({ selectedCompanyId: "company-1", selectedCompany: { id: "company-1", issuePrefix: "PAP" } }),
}));
vi.mock("../context/BreadcrumbContext", () => ({ useBreadcrumbs: () => ({ setBreadcrumbs: mockSetBreadcrumbs }) }));
vi.mock("../api/approvals", () => ({ approvalsApi: { list: () => Promise.resolve([]) } }));
vi.mock("../api/agents", () => ({ agentsApi: { list: () => Promise.resolve([]) } }));
vi.mock("@/plugins/slots", () => ({ usePluginSlots: () => ({ slots: mockSlots }) }));

describe("Approvals page breadcrumb", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    mockSlots = [{ type: "page", id: "approvals-page", pluginKey: "acme.approvals", displayName: "Approvals", routePath: "gateway-approvals" }];
  });

  afterEach(() => {
    flushSync(() => root?.unmount());
    root = null;
    container.remove();
    document.head.querySelectorAll('meta[name="paperclip-nav-mode"], meta[name="paperclip-brand-name"]').forEach((meta) => meta.remove());
    vi.clearAllMocks();
  });

  function setMeta(name: string, content: string) {
    const meta = document.createElement("meta");
    meta.setAttribute("name", name);
    meta.setAttribute("content", content);
    document.head.appendChild(meta);
  }

  function renderPage() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    root = createRoot(container);
    flushSync(() => {
      root!.render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/PAP/approvals/pending"]}>
            <Approvals />
          </MemoryRouter>
        </QueryClientProvider>,
      );
    });
  }

  it("stays Approvals without simple mode, even with a plugin Approvals page", () => {
    renderPage();
    expect(mockSetBreadcrumbs).toHaveBeenLastCalledWith([{ label: "Approvals" }]);
  });

  it("stays Approvals in simple mode without a plugin Approvals page", () => {
    setMeta("paperclip-nav-mode", "simple");
    mockSlots = [];
    renderPage();
    expect(mockSetBreadcrumbs).toHaveBeenLastCalledWith([{ label: "Approvals" }]);
  });

  it("is Paperclip approvals, or System approvals under a brand, once the plugin page took the name", () => {
    setMeta("paperclip-nav-mode", "simple");
    renderPage();
    expect(mockSetBreadcrumbs).toHaveBeenLastCalledWith([{ label: "Paperclip approvals" }]);
    flushSync(() => root?.unmount());
    setMeta("paperclip-brand-name", "infiniagent");
    renderPage();
    expect(mockSetBreadcrumbs).toHaveBeenLastCalledWith([{ label: "System approvals" }]);
  });
});
