// @vitest-environment jsdom

import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarAccountMenu } from "./SidebarAccountMenu";

// July fork: the account menu is where simple mode puts everyone's "My secrets".

const mockHiddenSettings = vi.fn();

vi.mock("@/context/CompanyContext", () => ({
  useCompany: () => ({ selectedCompanyId: "company-1", selectedCompany: { id: "company-1", issuePrefix: "PAP" } }),
  useOptionalCompany: () => ({ selectedCompanyId: "company-1", selectedCompany: { id: "company-1", issuePrefix: "PAP" } }),
}));
vi.mock("@/api/auth", () => ({
  authApi: { getSession: () => Promise.resolve({ user: { id: "user-1", name: "Olive Operator", email: "olive@example.com", image: null } }) },
}));
vi.mock("@/hooks/useCloudInstance", () => ({ useCloudInstance: () => null }));
vi.mock("@/hooks/useCloudSidebarLinks", () => ({ useCloudSidebarLinks: () => ({ inviteUrl: null, slackFeedback: null }) }));
vi.mock("@/hooks/useCompanyInviteAccess", () => ({ useCanInviteCompanyMembers: () => true }));
vi.mock("@/hooks/useHiddenSettings", () => ({ useHiddenSettings: () => mockHiddenSettings() }));
vi.mock("@/hooks/useSignOut", () => ({ useSignOut: () => ({ mutate: vi.fn(), isPending: false }) }));
vi.mock("@/hooks/useStagingCommit", () => ({ useStagingCommit: () => null }));
vi.mock("../context/SidebarContext", () => ({ useSidebar: () => ({ isMobile: false, setSidebarOpen: vi.fn() }) }));
vi.mock("./ThemeToggle", () => ({ ThemeToggle: () => <button type="button">Theme</button> }));
vi.mock("./SidebarServerInfo", () => ({ SidebarServerInfo: () => null }));

describe("SidebarAccountMenu My secrets entry", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    mockHiddenSettings.mockReturnValue({ hidden: new Set<string>(), loaded: true });
  });

  afterEach(() => {
    flushSync(() => root?.unmount());
    root = null;
    container.remove();
    document.head.querySelectorAll('meta[name="paperclip-nav-mode"]').forEach((meta) => meta.remove());
    vi.clearAllMocks();
  });

  function setSimpleMode() {
    const meta = document.createElement("meta");
    meta.setAttribute("name", "paperclip-nav-mode");
    meta.setAttribute("content", "simple");
    document.head.appendChild(meta);
  }

  async function renderOpenMenu() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    root = createRoot(container);
    flushSync(() => {
      root!.render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/PAP/decisions"]}>
            <TooltipProvider>
              <SidebarAccountMenu deploymentMode="authenticated" open onOpenChange={() => {}} />
            </TooltipProvider>
          </MemoryRouter>
        </QueryClientProvider>,
      );
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  function menuLinks() {
    return Array.from(document.body.querySelectorAll('[aria-label="Account"] a')).map((link) => ({
      label: link.textContent?.trim(),
      href: link.getAttribute("href"),
    }));
  }

  it("offers My secrets in simple mode, opening the personal tab", async () => {
    setSimpleMode();
    await renderOpenMenu();
    const mySecrets = menuLinks().find((link) => link.label === "My secrets");
    expect(mySecrets?.href).toBe("/PAP/company/settings/secrets?tab=my-secrets");
    expect(menuLinks().map((link) => link.label)).not.toContain("Settings");
  });

  it("leaves it out when the operator hides the Secrets page", async () => {
    setSimpleMode();
    mockHiddenSettings.mockReturnValue({ hidden: new Set(["company.secrets"]), loaded: true });
    await renderOpenMenu();
    expect(menuLinks().map((link) => link.label)).not.toContain("My secrets");
  });

  it("keeps upstream's menu (Settings, no My secrets) without simple mode", async () => {
    await renderOpenMenu();
    const labels = menuLinks().map((link) => link.label);
    expect(labels).toContain("Settings");
    expect(labels).not.toContain("My secrets");
  });
});
