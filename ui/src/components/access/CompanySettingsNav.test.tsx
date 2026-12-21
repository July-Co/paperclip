// @vitest-environment jsdom

import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentBoardAccess } from "@/api/access";
import { queryKeys } from "@/lib/queryKeys";
import { CompanySettingsNav, getCompanySettingsTab } from "./CompanySettingsNav";

const mockNavigate = vi.fn();
const mockUseLocation = vi.fn();
const mockUseHiddenSettings = vi.fn();
const mockUseCloudInstance = vi.fn();
const mockUseCompany = vi.fn();
const mockUsePluginSlots = vi.fn();

vi.mock("@/lib/router", () => ({
  useLocation: () => mockUseLocation(),
  useNavigate: () => mockNavigate,
}));

vi.mock("@/hooks/useHiddenSettings", () => ({
  useHiddenSettings: () => mockUseHiddenSettings(),
}));

vi.mock("@/hooks/useCloudInstance", () => ({
  useCloudInstance: () => mockUseCloudInstance(),
}));

vi.mock("@/context/CompanyContext", () => ({
  useCompany: () => mockUseCompany(),
}));

vi.mock("@/plugins/slots", () => ({
  usePluginSlots: (...args: unknown[]) => mockUsePluginSlots(...args),
}));

vi.mock("@/context/SidebarContext", () => ({
  useSidebar: () => ({ isMobile: true }),
}));

vi.mock("@/api/access", () => ({
  accessApi: { getCurrentBoardAccess: () => new Promise(() => {}) },
}));

function withQueryClient(node: ReactNode, boardAccess?: CurrentBoardAccess) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (boardAccess) queryClient.setQueryData(queryKeys.access.currentBoardAccess, boardAccess);
  return <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>;
}

describe("CompanySettingsNav", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    mockUseLocation.mockReturnValue({ pathname: "/PAP/company/settings" });
    mockUseHiddenSettings.mockReturnValue({ hidden: new Set<string>() });
    mockUseCloudInstance.mockReturnValue(false);
    mockUseCompany.mockReturnValue({ selectedCompanyId: "company-1" });
    mockUsePluginSlots.mockReturnValue({
      slots: [
        {
          id: "billing-settings",
          pluginKey: "paperclip.billing",
          displayName: "Billing",
          routePath: "billing",
        },
      ],
    });
  });

  afterEach(() => {
    flushSync(() => root?.unmount());
    root = null;
    container.remove();
    vi.clearAllMocks();
  });

  it("includes companySettingsPluginSlots and navigates to their routes", () => {
    root = createRoot(container);
    flushSync(() => {
      root!.render(withQueryClient(<CompanySettingsNav />));
    });

    const select = container.querySelector("select") as HTMLSelectElement;
    expect(select).not.toBeNull();
    const optionTexts = Array.from(select.options).map((opt) => opt.textContent);
    expect(optionTexts).toContain("Billing");
    expect(optionTexts).toContain("Export");

    const billingOption = Array.from(select.options).find((opt) => opt.textContent === "Billing");
    expect(billingOption).toBeDefined();

    flushSync(() => {
      select.value = billingOption!.value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(mockNavigate).toHaveBeenCalledWith("/company/settings/billing");
  });

  it("navigates Export to /company/export (not /company/settings/export)", () => {
    root = createRoot(container);
    flushSync(() => {
      root!.render(withQueryClient(<CompanySettingsNav />));
    });

    const select = container.querySelector("select") as HTMLSelectElement;
    flushSync(() => {
      select.value = "export";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(mockNavigate).toHaveBeenCalledWith("/company/export");
  });

  it("leaves local-execution, experimental and import/export pages out in simple navigation mode", () => {
    const meta = document.createElement("meta");
    meta.setAttribute("name", "paperclip-nav-mode");
    meta.setAttribute("content", "simple");
    document.head.appendChild(meta);
    try {
      root = createRoot(container);
      flushSync(() => {
        root!.render(withQueryClient(<CompanySettingsNav />));
      });
      const select = container.querySelector("select") as HTMLSelectElement;
      const optionTexts = Array.from(select.options).map((opt) => opt.textContent);
      expect(optionTexts).toEqual(["General", "Profile", "Members", "Billing", "Secrets", "Connections", "Access", "System plugins"]);
    } finally {
      meta.remove();
    }
  });

  it("leaves an operator under PAPERCLIP_MEMBER_SCOPE=strict only their profile, plugin pages and My secrets", () => {
    const meta = document.createElement("meta");
    meta.setAttribute("name", "paperclip-member-scope");
    meta.setAttribute("content", "strict");
    document.head.appendChild(meta);
    const access = (role: "owner" | "operator"): CurrentBoardAccess => ({
      user: null, userId: "user-1", isInstanceAdmin: false, companyIds: ["company-1"],
      memberships: [{ companyId: "company-1", membershipRole: role, status: "active" }], source: "session", keyId: null,
    });
    const options = () => Array.from((container.querySelector("select") as HTMLSelectElement).options).map((opt) => opt.textContent);
    try {
      root = createRoot(container);
      flushSync(() => {
        root!.render(withQueryClient(<CompanySettingsNav />, access("operator")));
      });
      expect(options()).toEqual(["Profile", "Billing", "My secrets"]);
      flushSync(() => root?.unmount());
      root = createRoot(container);
      flushSync(() => {
        root!.render(withQueryClient(<CompanySettingsNav />, access("owner")));
      });
      expect(options()).toContain("General");
      expect(options()).toContain("Secrets");
      expect(options()).toContain("Members");
    } finally {
      meta.remove();
    }
  });

  it("resolves plugin settings routes to the matching plugin tab without built-in prefix collisions", () => {
    const slots = [
      {
        id: "billing-settings",
        pluginKey: "paperclip.billing",
        displayName: "Billing",
        routePath: "billing",
      },
      {
        id: "secrets-manager",
        pluginKey: "acme.vault",
        displayName: "Secrets Manager",
        routePath: "secrets-manager",
      },
    ];
    expect(getCompanySettingsTab("/PAP/company/settings/billing", slots)).toBe(
      "plugin:paperclip.billing:billing-settings",
    );
    expect(getCompanySettingsTab("/PAP/company/settings/secrets-manager", slots)).toBe(
      "plugin:acme.vault:secrets-manager",
    );
    expect(getCompanySettingsTab("/PAP/company/settings/secrets", slots)).toBe("secrets");
    expect(getCompanySettingsTab("/PAP/company/export/files/agent.md", slots)).toBe("export");
  });
});
