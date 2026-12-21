// @vitest-environment jsdom

import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentBoardAccess } from "@/api/access";
import { queryKeys } from "@/lib/queryKeys";
import { Sidebar } from "./Sidebar";

const mockGetCurrentBoardAccess = vi.fn();
const mockHiddenSettings = vi.fn();

vi.mock("@/api/access", () => ({
  accessApi: { getCurrentBoardAccess: () => mockGetCurrentBoardAccess() },
}));

vi.mock("../context/CompanyContext", () => ({
  useCompany: () => ({ selectedCompanyId: "company-1", selectedCompany: { id: "company-1", issuePrefix: "PAP" } }),
}));

vi.mock("../context/DialogContext", () => ({
  useDialogActions: () => ({ openNewIssue: vi.fn() }),
}));

vi.mock("../context/SidebarContext", () => ({
  useSidebar: () => ({ isMobile: false, setSidebarOpen: vi.fn() }),
}));

vi.mock("@/hooks/useCoordinatorWorkspaceEnabled", () => ({
  useCoordinatorWorkspaceEnabled: () => ({ enabled: true, userId: "user-1" }),
}));

vi.mock("@/hooks/useCoordinatorAttentionCount", () => ({
  useCoordinatorAttentionCount: () => 3,
}));

vi.mock("../hooks/useInboxBadge", () => ({
  useInboxBadge: () => ({ inbox: 0, approvals: 2, failedRuns: 0, joinRequests: 0 }),
}));

vi.mock("@/hooks/useAgentChatNavigation", () => ({
  useAgentChatNavigation: () => ({ chats: { data: [{ id: "chat-1", isUnreadForMe: true }, { id: "chat-2", isUnreadForMe: false }] } }),
}));

vi.mock("@/hooks/useHiddenSettings", () => ({
  useHiddenSettings: () => mockHiddenSettings(),
}));

interface MockSlot {
  type: string;
  id: string;
  pluginKey: string;
  displayName: string;
  routePath?: string;
}

const GATEWAY_PAGE: MockSlot = {
  type: "page",
  id: "approvals-page",
  pluginKey: "infiniagent.gateway-approvals",
  displayName: "Gateway approvals",
  routePath: "gateway-approvals",
};
let mockSlots: MockSlot[] = [GATEWAY_PAGE];

vi.mock("@/plugins/slots", () => ({
  usePluginSlots: () => ({ slots: mockSlots }),
  PluginSlotOutlet: ({ slotTypes }: { slotTypes: string[] }) => <div data-testid={`plugin-outlet-${slotTypes.join("-")}`} />,
}));

vi.mock("@/plugins/launchers", () => ({
  PluginLauncherOutlet: () => <div data-testid="plugin-launchers" />,
}));

vi.mock("./SidebarCompanyMenu", () => ({
  SidebarCompanyMenu: () => <button type="button">Organization switcher</button>,
}));

vi.mock("./CoordinatorSidebar", () => ({
  CoordinatorSidebar: () => <nav data-testid="upstream-coordinator-sidebar" />,
}));

function access(role: "owner" | "admin" | "operator" | "viewer" | null, overrides: Partial<CurrentBoardAccess> = {}): CurrentBoardAccess {
  return {
    user: { id: "user-1", email: "user@example.com", name: "User", image: null },
    userId: "user-1",
    isInstanceAdmin: false,
    companyIds: ["company-1"],
    memberships: role ? [{ companyId: "company-1", membershipRole: role, status: "active" }] : [],
    source: "session",
    keyId: null,
    ...overrides,
  };
}

describe("Sidebar navigation mode", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    mockHiddenSettings.mockReturnValue({ hidden: new Set<string>(), loaded: true });
    mockSlots = [GATEWAY_PAGE];
  });

  afterEach(() => {
    flushSync(() => root?.unmount());
    root = null;
    container.remove();
    document.head.querySelectorAll('meta[name="paperclip-nav-mode"], meta[name="paperclip-brand-name"]').forEach((meta) => meta.remove());
    vi.clearAllMocks();
  });

  function setSimpleMode() {
    const meta = document.createElement("meta");
    meta.setAttribute("name", "paperclip-nav-mode");
    meta.setAttribute("content", "simple");
    document.head.appendChild(meta);
  }

  async function renderSidebar(boardAccess: CurrentBoardAccess, path = "/PAP/issues") {
    mockGetCurrentBoardAccess.mockResolvedValue(boardAccess);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(queryKeys.access.currentBoardAccess, boardAccess);
    root = createRoot(container);
    flushSync(() => {
      root!.render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={[path]}>
            <Sidebar />
          </MemoryRouter>
        </QueryClientProvider>,
      );
    });
    await Promise.resolve();
  }

  function navLabels() {
    return Array.from(container.querySelectorAll("nav a")).map((link) => link.textContent?.replace(/\d+$/, "").trim());
  }

  function adminToggle() {
    return Array.from(container.querySelectorAll("button")).find((button) => button.textContent?.includes("Admin"));
  }

  it("keeps upstream's sidebar when no nav mode is configured", async () => {
    await renderSidebar(access("owner"));
    expect(container.querySelector('[data-testid="upstream-coordinator-sidebar"]')).not.toBeNull();
    expect(container.querySelector('[data-nav-mode="simple"]')).toBeNull();
  });

  it("renders Inbox, Chat, Tasks, Agents, Approvals, then plugin pages, with their counts", async () => {
    setSimpleMode();
    await renderSidebar(access("viewer"));
    expect(container.querySelector('[data-testid="upstream-coordinator-sidebar"]')).toBeNull();
    expect(container.querySelector('[data-nav-mode="simple"]')).not.toBeNull();
    expect(navLabels()).toEqual(["Inbox", "Chat", "Tasks", "Agents", "Approvals", "Gateway approvals"]);
    const hrefs = Array.from(container.querySelectorAll("nav a")).map((link) => link.getAttribute("href"));
    expect(hrefs).toEqual(["/PAP/decisions", "/PAP/chats", "/PAP/issues", "/PAP/agents", "/PAP/approvals", "/PAP/gateway-approvals"]);
    expect(container.querySelector('[aria-label="3 decisions"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="2 pending approvals"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="1 unread chats"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="plugin-outlet-sidebar"]')).not.toBeNull();
  });

  it("hides the Admin section from non-admin members", async () => {
    setSimpleMode();
    for (const role of ["operator", "viewer", null] as const) {
      await renderSidebar(access(role));
      expect(adminToggle()).toBeUndefined();
      expect(navLabels()).not.toContain("Settings");
      flushSync(() => root?.unmount());
      root = null;
    }
  });

  it("shows a collapsed Admin section to owners, admins and instance admins", async () => {
    setSimpleMode();
    for (const boardAccess of [access("owner"), access("admin"), access(null, { isInstanceAdmin: true })]) {
      await renderSidebar(boardAccess);
      const toggle = adminToggle();
      expect(toggle).toBeDefined();
      expect(navLabels()).not.toContain("Costs");
      flushSync(() => toggle!.click());
      expect(navLabels()).toEqual([
        "Inbox", "Chat", "Tasks", "Agents", "Approvals", "Gateway approvals",
        "Dashboard", "Costs", "Activity", "Routines", "Artifacts", "Members", "Secrets", "Plugins", "Settings",
      ]);
      flushSync(() => root?.unmount());
      root = null;
    }
  });

  it("opens Admin on an Admin page and drops operator-hidden pages from it", async () => {
    setSimpleMode();
    mockHiddenSettings.mockReturnValue({ hidden: new Set(["company.secrets"]), loaded: true });
    await renderSidebar(access("owner"), "/PAP/activity/costs");
    expect(navLabels()).toContain("Costs");
    expect(navLabels()).toContain("Members");
    expect(navLabels()).not.toContain("Secrets");
  });

  it("moves Paperclip's own approvals page into Admin when a plugin page is called Approvals", async () => {
    setSimpleMode();
    // The plugin links its page from its own sidebar slot (rendered by the
    // mocked outlet), so the host adds no page row for it.
    mockSlots = [
      { ...GATEWAY_PAGE, displayName: "Approvals" },
      { type: "sidebar", id: "approvals-link", pluginKey: "infiniagent.gateway-approvals", displayName: "Approvals" },
    ];
    await renderSidebar(access("owner"));
    expect(navLabels()).toEqual(["Inbox", "Chat", "Tasks", "Agents"]);
    expect(container.querySelector('[aria-label="2 pending approvals"]')).toBeNull();
    expect(container.querySelector('[data-testid="plugin-outlet-sidebar"]')).not.toBeNull();
    flushSync(() => adminToggle()!.click());
    expect(navLabels()).toEqual([
      "Inbox", "Chat", "Tasks", "Agents",
      "Paperclip approvals", "Dashboard", "Costs", "Activity", "Routines", "Artifacts", "Members", "Secrets", "Plugins", "Settings",
    ]);
    const core = Array.from(container.querySelectorAll("nav a")).find((link) => link.textContent?.includes("Paperclip approvals"));
    expect(core?.getAttribute("href")).toBe("/PAP/approvals");
  });

  it("labels the moved core approvals row without the Paperclip name under a brand", async () => {
    setSimpleMode();
    const brand = document.createElement("meta");
    brand.setAttribute("name", "paperclip-brand-name");
    brand.setAttribute("content", "infiniagent");
    document.head.appendChild(brand);
    mockSlots = [{ ...GATEWAY_PAGE, displayName: "Approvals" }];
    await renderSidebar(access("owner"));
    flushSync(() => adminToggle()!.click());
    expect(navLabels()).toContain("System approvals");
    expect(navLabels().join(" ")).not.toContain("Paperclip");
  });

  it("lists a plugin Approvals page without a sidebar slot as the one Approvals row", async () => {
    setSimpleMode();
    mockSlots = [{ ...GATEWAY_PAGE, displayName: " approvals " }];
    await renderSidebar(access("viewer"));
    expect(navLabels()).toEqual(["Inbox", "Chat", "Tasks", "Agents", "approvals"]);
    const hrefs = Array.from(container.querySelectorAll("nav a")).map((link) => link.getAttribute("href"));
    expect(hrefs).toEqual(["/PAP/decisions", "/PAP/chats", "/PAP/issues", "/PAP/agents", "/PAP/gateway-approvals"]);
    // A non-admin has no Admin section, and so no core approvals row at all.
    expect(adminToggle()).toBeUndefined();
  });

  it("opens Admin on Paperclip's own approvals page once it has moved there", async () => {
    setSimpleMode();
    mockSlots = [{ ...GATEWAY_PAGE, displayName: "Approvals" }];
    await renderSidebar(access("owner"), "/PAP/approvals");
    expect(navLabels()).toContain("Paperclip approvals");
  });
});
