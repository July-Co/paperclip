// @vitest-environment jsdom

import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentBoardAccess } from "@/api/access";
import { queryKeys } from "@/lib/queryKeys";
import { AgentContextualSidebar } from "./AgentContextualSidebar";

// July fork: the agent page's sections that PAPERCLIP_MEMBER_SCOPE=strict refuses are not offered.

vi.mock("@/context/CompanyContext", () => ({
  useCompany: () => ({ selectedCompanyId: "company-1", selectedCompany: { id: "company-1", issuePrefix: "PAP" } }),
}));
vi.mock("@/context/SidebarContext", () => ({ useSidebar: () => ({ isMobile: false, setSidebarOpen: vi.fn() }) }));
vi.mock("@/api/access", () => ({ accessApi: { getCurrentBoardAccess: () => new Promise(() => {}) } }));
vi.mock("@/api/agents", () => ({ agentsApi: { get: () => new Promise(() => {}) } }));
vi.mock("@/plugins/slots", () => ({ usePluginSlots: () => ({ slots: [] }) }));
vi.mock("@/plugins/useAgentEnvironmentSlots", () => ({ useAgentEnvironmentSlots: () => ({ slots: [] }) }));

function access(role: "owner" | "operator" | "viewer"): CurrentBoardAccess {
  return {
    user: null,
    userId: "user-1",
    isInstanceAdmin: false,
    companyIds: ["company-1"],
    memberships: [{ companyId: "company-1", membershipRole: role, status: "active" }],
    source: "session",
    keyId: null,
  };
}

describe("AgentContextualSidebar under PAPERCLIP_MEMBER_SCOPE=strict", () => {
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
    document.head.querySelectorAll('meta[name="paperclip-member-scope"]').forEach((meta) => meta.remove());
  });

  function setStrict() {
    const meta = document.createElement("meta");
    meta.setAttribute("name", "paperclip-member-scope");
    meta.setAttribute("content", "strict");
    document.head.appendChild(meta);
  }

  function renderNav(boardAccess: CurrentBoardAccess) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(queryKeys.access.currentBoardAccess, boardAccess);
    root = createRoot(container);
    flushSync(() => {
      root!.render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/PAP/agents/analyst/overview"]}>
            <AgentContextualSidebar agentRef="analyst" agentId="agent-1" agentName="Analyst" />
          </MemoryRouter>
        </QueryClientProvider>,
      );
    });
  }

  const labels = () => Array.from(container.querySelectorAll("nav a")).map((link) => link.textContent?.trim());
  const sections = () => Array.from(container.querySelectorAll('[data-slot="contextual-sidebar-section-label"]')).map((el) => el.textContent);

  it("offers every section with the setting off", () => {
    renderNav(access("viewer"));
    expect(labels()).toEqual([
      "Overview", "Identity", "Harness / Runtime", "Secrets & variables", "Permissions / Trust", "Advanced",
      "Activity", "Runs", "Costs", "Budgets",
    ]);
  });

  it("drops Activity, Costs and Budgets for an operator, and keeps them for an owner", () => {
    setStrict();
    renderNav(access("operator"));
    expect(labels()).toEqual([
      "Overview", "Identity", "Harness / Runtime", "Secrets & variables", "Permissions / Trust", "Advanced", "Runs",
    ]);
    flushSync(() => root?.unmount());
    renderNav(access("owner"));
    expect(labels()).toContain("Costs");
    expect(labels()).toContain("Budgets");
  });

  it("also drops the configuration sections for a viewer", () => {
    setStrict();
    renderNav(access("viewer"));
    expect(labels()).toEqual(["Overview", "Runs"]);
    expect(sections()).toEqual(["Agent", "Audit"]);
  });
});
