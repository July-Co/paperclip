// @vitest-environment jsdom

import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentBoardAccess } from "@/api/access";
import { queryKeys } from "@/lib/queryKeys";
import { Secrets } from "./Secrets";

// July fork: the Secrets page for a member PAPERCLIP_MEMBER_SCOPE=strict refuses company secrets.

const mockSecretsApi = vi.hoisted(() => ({
  list: vi.fn(),
  listMyUserSecrets: vi.fn(),
}));

vi.mock("../api/secrets", () => ({
  secretsApi: new Proxy(mockSecretsApi as Record<string, unknown>, {
    get: (target, key: string) => target[key] ?? (() => Promise.resolve([])),
  }),
}));

vi.mock("../api/access", () => ({
  accessApi: { getCurrentBoardAccess: () => new Promise(() => {}), listUserDirectory: () => Promise.resolve({ users: [] }) },
}));

vi.mock("../api/agents", () => ({
  agentsApi: { list: () => Promise.resolve([]) },
}));

vi.mock("../context/CompanyContext", () => ({
  useCompany: () => ({ selectedCompanyId: "company-1", selectedCompany: { id: "company-1", issuePrefix: "PAP" } }),
}));

const mockSetBreadcrumbs = vi.fn();
vi.mock("../context/BreadcrumbContext", () => ({
  useBreadcrumbs: () => ({ setBreadcrumbs: mockSetBreadcrumbs }),
}));

vi.mock("../context/ToastContext", () => ({
  useToastActions: () => ({ pushToast: vi.fn() }),
}));

vi.mock("../context/SidebarContext", () => ({
  useSidebar: () => ({ isMobile: false, setSidebarOpen: vi.fn() }),
}));

vi.mock("../hooks/useHiddenSettings", () => ({
  useHiddenSettings: () => ({ hidden: new Set<string>(), loaded: true }),
}));

function access(role: "owner" | "operator" | "viewer"): CurrentBoardAccess {
  return {
    user: { id: "user-1", email: "user@example.com", name: "User", image: null },
    userId: "user-1",
    isInstanceAdmin: false,
    companyIds: ["company-1"],
    memberships: [{ companyId: "company-1", membershipRole: role, status: "active" }],
    source: "session",
    keyId: null,
  };
}

const CLAUDE_ENTRY = {
  definition: {
    id: "def-1",
    companyId: "company-1",
    key: "CLAUDE_CODE_OAUTH_TOKEN",
    name: "Claude Code OAuth token",
    description: null,
    usageGuidance: null,
    status: "active",
    provider: "local_encrypted",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  secret: null,
};

describe("Secrets page under PAPERCLIP_MEMBER_SCOPE=strict", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    mockSecretsApi.list.mockResolvedValue([]);
    mockSecretsApi.listMyUserSecrets.mockResolvedValue([CLAUDE_ENTRY]);
  });

  afterEach(() => {
    flushSync(() => root?.unmount());
    root = null;
    container.remove();
    document.head.querySelectorAll('meta[name="paperclip-member-scope"]').forEach((meta) => meta.remove());
    vi.clearAllMocks();
  });

  function setStrict() {
    const meta = document.createElement("meta");
    meta.setAttribute("name", "paperclip-member-scope");
    meta.setAttribute("content", "strict");
    document.head.appendChild(meta);
  }

  async function renderSecrets(boardAccess: CurrentBoardAccess | undefined, path = "/PAP/company/settings/secrets") {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    if (boardAccess) queryClient.setQueryData(queryKeys.access.currentBoardAccess, boardAccess);
    root = createRoot(container);
    flushSync(() => {
      root!.render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={[path]}>
            <Secrets />
          </MemoryRouter>
        </QueryClientProvider>,
      );
    });
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  }

  const text = () => container.textContent ?? "";
  const tabLabels = () => Array.from(container.querySelectorAll('[role="tab"]')).map((tab) => tab.textContent?.trim());

  it("shows an operator only their own secrets: no company tab, no admin controls, no error", async () => {
    setStrict();
    await renderSecrets(access("operator"));
    expect(container.querySelector('[data-testid="my-secrets-page"]')).not.toBeNull();
    expect(container.querySelector("h1")?.textContent).toBe("My secrets");
    expect(text()).toContain("Claude Code OAuth token");
    expect(text()).not.toContain("New secret");
    expect(text()).not.toContain("Couldn't load");
    expect(text()).not.toContain("How secrets work");
    expect(tabLabels()).toEqual([]);
    expect(mockSecretsApi.list).not.toHaveBeenCalled();
    expect(mockSetBreadcrumbs).toHaveBeenCalledWith([{ label: "My secrets" }]);
  });

  it("does the same for a viewer, and renders nothing until the access snapshot is known", async () => {
    setStrict();
    await renderSecrets(undefined);
    expect(text()).toBe("");
    expect(mockSecretsApi.list).not.toHaveBeenCalled();
    flushSync(() => root?.unmount());
    await renderSecrets(access("viewer"));
    expect(container.querySelector("h1")?.textContent).toBe("My secrets");
  });

  it("keeps the full page for an owner, opening on My secrets when asked", async () => {
    setStrict();
    await renderSecrets(access("owner"), "/PAP/company/settings/secrets?tab=my-secrets");
    expect(container.querySelector('[data-testid="my-secrets-page"]')).toBeNull();
    expect(text()).toContain("New secret");
    expect(tabLabels()).toEqual(expect.arrayContaining(["Secrets", "My secrets"]));
    const selected = container.querySelector('[role="tab"][aria-selected="true"]');
    expect(selected?.textContent?.trim()).toBe("My secrets");
    expect(mockSecretsApi.list).toHaveBeenCalled();
  });

  it("is upstream's page for an operator when the setting is off", async () => {
    await renderSecrets(access("operator"));
    expect(container.querySelector('[data-testid="my-secrets-page"]')).toBeNull();
    expect(text()).toContain("New secret");
    const selected = container.querySelector('[role="tab"][aria-selected="true"]');
    expect(selected?.textContent?.trim()).toBe("Secrets");
  });
});
