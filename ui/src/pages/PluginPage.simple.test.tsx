// @vitest-environment jsdom

import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryKeys } from "@/lib/queryKeys";
import { PluginPage } from "./PluginPage";

// July fork: in simple mode a plugin page (e.g. the approvals plugin) is a destination of its own.

const mockSetBreadcrumbs = vi.fn();

vi.mock("@/context/CompanyContext", () => ({
  useCompany: () => ({
    companies: [{ id: "company-1", issuePrefix: "PAP" }],
    selectedCompanyId: "company-1",
    selectedCompany: { id: "company-1", issuePrefix: "PAP" },
  }),
}));
vi.mock("@/context/BreadcrumbContext", () => ({ useBreadcrumbs: () => ({ setBreadcrumbs: mockSetBreadcrumbs }) }));
vi.mock("@/api/plugins", () => ({ pluginsApi: { listUiContributions: () => new Promise(() => {}) } }));
vi.mock("@/plugins/slots", () => ({
  PluginSlotMount: () => <div data-testid="plugin-page-mount" />,
  resolveRouteSidebarSlot: () => null,
}));

const CONTRIBUTIONS = [{
  pluginId: "plugin-1",
  pluginKey: "infiniagent.gateway-approvals",
  displayName: "Gateway approvals",
  version: "0.3.0",
  slots: [{ type: "page", id: "approvals-page", displayName: "Approvals", exportName: "ApprovalsPage", routePath: "gateway-approvals" }],
}];

describe("PluginPage chrome", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    flushSync(() => root?.unmount());
    root = null;
    container.remove();
    document.head.querySelectorAll('meta[name="paperclip-nav-mode"]').forEach((meta) => meta.remove());
    vi.clearAllMocks();
  });

  function renderPage() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(queryKeys.plugins.uiContributions, CONTRIBUTIONS);
    root = createRoot(container);
    flushSync(() => {
      root!.render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/PAP/gateway-approvals"]}>
            <Routes>
              <Route path="/:companyPrefix/:pluginRoutePath" element={<PluginPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
    });
  }

  it("keeps upstream's System plugins crumb and Back link without simple mode", () => {
    renderPage();
    expect(mockSetBreadcrumbs).toHaveBeenLastCalledWith([
      { label: "System plugins", href: "/company/settings/instance/plugins" },
      { label: "Gateway approvals" },
    ]);
    expect(container.textContent).toContain("Back");
  });

  it("titles the page by its own name, with no admin crumb or Back link, in simple mode", () => {
    const meta = document.createElement("meta");
    meta.setAttribute("name", "paperclip-nav-mode");
    meta.setAttribute("content", "simple");
    document.head.appendChild(meta);
    renderPage();
    expect(mockSetBreadcrumbs).toHaveBeenLastCalledWith([{ label: "Approvals" }]);
    expect(container.textContent).not.toContain("Back");
    expect(container.querySelector('[data-testid="plugin-page-mount"]')).not.toBeNull();
  });
});
