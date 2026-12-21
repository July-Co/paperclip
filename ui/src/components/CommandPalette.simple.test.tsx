// @vitest-environment jsdom

// July fork: in simple navigation the command palette offers only what the
// simple navigation offers the user; upstream's palette is unchanged otherwise.
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentBoardAccess } from "@/api/access";
import { CommandPalette } from "./CommandPalette";

const mockBoardAccess = vi.fn();

vi.mock("../context/CompanyContext", () => ({
  useCompany: () => ({ selectedCompanyId: "company-1", selectedCompany: { id: "company-1", issuePrefix: "PAP" } }),
}));
vi.mock("@/context/CompanyContext", () => ({
  useCompany: () => ({ selectedCompanyId: "company-1", selectedCompany: { id: "company-1", issuePrefix: "PAP" } }),
}));
vi.mock("../context/DialogContext", () => ({
  useDialogActions: () => ({ openNewIssue: vi.fn(), openNewAgent: vi.fn() }),
}));
vi.mock("../context/SidebarContext", () => ({
  useSidebar: () => ({ isMobile: false, setSidebarOpen: vi.fn() }),
}));
vi.mock("@/hooks/useCombinedInboxTasksEnabled", () => ({ useCombinedInboxTasksEnabled: () => ({ enabled: false }) }));
vi.mock("@/hooks/useResponsibilitiesEnabled", () => ({ useResponsibilitiesEnabled: () => ({ enabled: false }) }));
vi.mock("@/hooks/useHiddenSettings", () => ({ useHiddenSettings: () => ({ hidden: new Set<string>(), loaded: true }) }));
vi.mock("@/plugins/slots", () => ({ usePluginSlots: () => ({ slots: [] }) }));
vi.mock("@/api/access", () => ({ accessApi: { getCurrentBoardAccess: () => mockBoardAccess() } }));
vi.mock("../api/issues", () => ({ issuesApi: { list: async () => [], listLabels: async () => [] } }));
vi.mock("../api/auth", () => ({ authApi: { getSession: async () => null } }));
vi.mock("../api/agents", () => ({ agentsApi: { list: async () => [] } }));
vi.mock("../api/instanceSettings", () => ({ instanceSettingsApi: { getExperimental: async () => ({}) } }));
vi.mock("@/lib/company-projects-query", () => ({
  companyProjectsQuery: () => ({ queryKey: ["projects"], queryFn: async () => [{ id: "p1", name: "Launch", description: null }] }),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
// cmdk measures its list; jsdom has neither of these.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

function access(role: "owner" | "operator"): CurrentBoardAccess {
  return {
    user: { id: "user-1", email: "u@example.com", name: "U", image: null },
    userId: "user-1",
    isInstanceAdmin: false,
    companyIds: ["company-1"],
    memberships: [{ companyId: "company-1", membershipRole: role, status: "active" }],
    source: "session",
    keyId: null,
  };
}

describe("CommandPalette in simple navigation", () => {
  let root: Root | null = null;
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    if (root) flushSync(() => root!.unmount());
    root = null;
    container.remove();
    document.body.innerHTML = "";
    document.head.querySelectorAll('meta[name="paperclip-nav-mode"]').forEach((meta) => meta.remove());
  });

  async function openPalette() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    root = createRoot(container);
    flushSync(() => root!.render(
      <MemoryRouter initialEntries={["/PAP/decisions"]}>
        <QueryClientProvider client={client}><CommandPalette /></QueryClientProvider>
      </MemoryRouter>,
    ));
    flushSync(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true })));
    await vi.waitFor(() => expect(document.body.querySelector("[cmdk-group-heading]")).not.toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  function group(heading: string) {
    const headingEl = Array.from(document.body.querySelectorAll("[cmdk-group-heading]")).find((el) => el.textContent === heading);
    return Array.from(headingEl?.parentElement?.querySelectorAll("[cmdk-item]") ?? []).map((item) => item.textContent?.trim());
  }

  function setSimple() {
    const meta = document.createElement("meta");
    meta.setAttribute("name", "paperclip-nav-mode");
    meta.setAttribute("content", "simple");
    document.head.appendChild(meta);
  }

  it("keeps upstream's pages and actions without a nav mode", async () => {
    mockBoardAccess.mockResolvedValue(access("operator"));
    await openPalette();
    expect(group("Pages")).toEqual(["Dashboard", "Inbox", "Tasks", "Projects", "Goals", "Agents", "Costs", "Activity"]);
    expect(group("Actions")).toEqual(["Create new taskC", "Create new agent", "Create new project"]);
  });

  it("offers a member only the simple navigation's primary rows", async () => {
    setSimple();
    mockBoardAccess.mockResolvedValue(access("operator"));
    await openPalette();
    await vi.waitFor(() => expect(group("Pages")).toEqual(["Inbox", "Chat", "Tasks", "Agents", "Approvals"]));
    expect(group("Actions")).toEqual(["Create new taskC"]);
    expect(group("Projects")).toEqual([]);
  });

  it("adds the Admin rows for an owner", async () => {
    setSimple();
    mockBoardAccess.mockResolvedValue(access("owner"));
    await openPalette();
    await vi.waitFor(() => expect(group("Pages")).toEqual([
      "Inbox", "Chat", "Tasks", "Agents", "Approvals",
      "Dashboard", "Costs", "Activity", "Routines", "Artifacts", "Members", "Secrets", "Plugins", "Settings",
    ]));
  });
});
