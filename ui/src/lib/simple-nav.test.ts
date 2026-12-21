// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import type { CurrentBoardAccess } from "@/api/access";
import { resolveCompanyHomePath } from "./company-home";
import { navMode } from "./product-branding";
import {
  SIMPLE_ADMIN_NAV,
  SIMPLE_PRIMARY_NAV,
  canSeeSimpleAdminNav,
  coreApprovalsLabel,
  isSimpleAdminPath,
  isSimpleNav,
  PLUGIN_APPROVALS_PAGE_NAME,
  pluginApprovalsPagePath,
  pluginPageNavItems,
  pluginProvidesApprovalsPage,
  simpleAdminNav,
  simpleNavHidesSetting,
  simplePrimaryNav,
  visibleSimpleAdminNav,
} from "./simple-nav";

function setNavModeMeta(content: string) {
  const meta = document.createElement("meta");
  meta.setAttribute("name", "paperclip-nav-mode");
  meta.setAttribute("content", content);
  document.head.appendChild(meta);
}

function boardAccess(overrides: Partial<CurrentBoardAccess> = {}): CurrentBoardAccess {
  return {
    user: { id: "user-1", email: "user@example.com", name: "User", image: null },
    userId: "user-1",
    isInstanceAdmin: false,
    companyIds: ["company-1"],
    memberships: [],
    source: "session",
    keyId: null,
    ...overrides,
  };
}

function member(role: NonNullable<CurrentBoardAccess["memberships"]>[number]["membershipRole"], status: "active" | "suspended" = "active", companyId = "company-1") {
  return boardAccess({ memberships: [{ companyId, membershipRole: role, status }] });
}

describe("nav mode switch", () => {
  afterEach(() => {
    document.head.querySelectorAll('meta[name="paperclip-nav-mode"], meta[name="paperclip-brand-name"]').forEach((meta) => meta.remove());
  });

  it("is upstream when the server injects nothing, and every simple-mode helper is inert", () => {
    expect(navMode()).toBe("upstream");
    expect(isSimpleNav()).toBe(false);
    expect(simpleNavHidesSetting("instance.experimental")).toBe(false);
    expect(resolveCompanyHomePath({ enabled: false, loaded: true })).toBe("/dashboard");
    expect(resolveCompanyHomePath({ enabled: true, loaded: true })).toBe("/responsibilities");
    expect(resolveCompanyHomePath({ enabled: false, loaded: false })).toBeNull();
  });

  it("ignores values other than simple", () => {
    setNavModeMeta("classic");
    expect(navMode()).toBe("upstream");
    expect(isSimpleNav()).toBe(false);
  });

  it("switches to simple mode from the meta tag: Inbox is home and local-execution settings leave the nav", () => {
    setNavModeMeta("simple");
    expect(navMode()).toBe("simple");
    expect(isSimpleNav()).toBe(true);
    expect(resolveCompanyHomePath({ enabled: true, loaded: false })).toBe("/decisions");
    for (const key of ["instance.environments", "instance.adapters", "instance.experimental", "company.import", "company.export"]) {
      expect(simpleNavHidesSetting(key)).toBe(true);
    }
    for (const key of ["company.members", "company.secrets", "instance.plugins", "instance.access", "instance.profile"]) {
      expect(simpleNavHidesSetting(key)).toBe(false);
    }
  });
});

describe("simple navigation definition", () => {
  it("lists Inbox, Chat, Tasks, Agents, Approvals in that order", () => {
    expect(SIMPLE_PRIMARY_NAV.map((item) => item.label)).toEqual(["Inbox", "Chat", "Tasks", "Agents", "Approvals"]);
    expect(SIMPLE_PRIMARY_NAV.map((item) => item.to)).toEqual(["/decisions", "/chats", "/issues", "/agents", "/approvals"]);
  });

  it("keeps operator-hidden pages out of Admin, and gated rows out until the policy is known", () => {
    const all = SIMPLE_ADMIN_NAV.map((item) => item.id);
    expect(visibleSimpleAdminNav(new Set(), true).map((item) => item.id)).toEqual(all);
    expect(visibleSimpleAdminNav(new Set(["company.secrets", "instance.plugins"]), true).map((item) => item.id))
      .toEqual(all.filter((id) => id !== "secrets" && id !== "plugins"));
    expect(visibleSimpleAdminNav(new Set(), false).map((item) => item.id))
      .toEqual(all.filter((id) => id !== "members" && id !== "secrets" && id !== "plugins"));
  });

  it("recognises Admin destinations so the section can open on them", () => {
    expect(isSimpleAdminPath("/activity/costs")).toBe(true);
    expect(isSimpleAdminPath("/company/settings/members")).toBe(true);
    expect(isSimpleAdminPath("/routines/abc/")).toBe(true);
    expect(isSimpleAdminPath("/issues")).toBe(false);
    expect(isSimpleAdminPath("/agents/all")).toBe(false);
  });
});

describe("Admin visibility by role", () => {
  it("shows Admin to active company owners and admins", () => {
    expect(canSeeSimpleAdminNav("company-1", member("owner"))).toBe(true);
    expect(canSeeSimpleAdminNav("company-1", member("admin"))).toBe(true);
  });

  it("hides Admin from operators, members, viewers and legacy members", () => {
    expect(canSeeSimpleAdminNav("company-1", member("operator"))).toBe(false);
    expect(canSeeSimpleAdminNav("company-1", member("viewer"))).toBe(false);
    expect(canSeeSimpleAdminNav("company-1", member("member"))).toBe(false);
    expect(canSeeSimpleAdminNav("company-1", member(null))).toBe(false);
    expect(canSeeSimpleAdminNav("company-1", boardAccess())).toBe(false);
  });

  it("judges the selected company only, and only active memberships", () => {
    expect(canSeeSimpleAdminNav("company-1", member("owner", "suspended"))).toBe(false);
    expect(canSeeSimpleAdminNav("company-1", member("owner", "active", "company-2"))).toBe(false);
    expect(canSeeSimpleAdminNav("company-2", member("owner", "active", "company-2"))).toBe(true);
  });

  it("shows Admin to instance admins and the trusted local board", () => {
    expect(canSeeSimpleAdminNav("company-1", boardAccess({ isInstanceAdmin: true }))).toBe(true);
    expect(canSeeSimpleAdminNav("company-1", boardAccess({ source: "local_implicit" }))).toBe(true);
  });

  it("fails closed while the access snapshot or company is unknown", () => {
    expect(canSeeSimpleAdminNav("company-1", undefined)).toBe(false);
    expect(canSeeSimpleAdminNav(null, member("owner"))).toBe(false);
  });
});

describe("plugin page entries", () => {
  it("lists routed plugin pages unless the plugin links them from its own sidebar slot", () => {
    expect(pluginPageNavItems([
      { type: "page", id: "approvals-page", pluginKey: "infiniagent.gateway-approvals", displayName: "Gateway approvals", routePath: "gateway-approvals" },
      { type: "dashboardWidget", id: "widget", pluginKey: "infiniagent.gateway-approvals", displayName: "Waiting for approval" },
      { type: "page", id: "unrouted", pluginKey: "acme.other", displayName: "No route", routePath: null },
      { type: "page", id: "linked-page", pluginKey: "acme.linked", displayName: "Linked", routePath: "/linked/" },
      { type: "sidebar", id: "linked-sidebar", pluginKey: "acme.linked", displayName: "Linked" },
    ], "PAP")).toEqual([
      { key: "infiniagent.gateway-approvals:approvals-page", label: "Gateway approvals", to: "/PAP/gateway-approvals" },
    ]);
  });
});

describe("a plugin approvals page", () => {
  const gatewayPage = { type: "page" as const, id: "approvals-page", pluginKey: "infiniagent.gateway-approvals", routePath: "gateway-approvals" };

  it("is a routed plugin page named Approvals, whatever the plugin", () => {
    expect(PLUGIN_APPROVALS_PAGE_NAME).toBe("Approvals");
    expect(pluginProvidesApprovalsPage([])).toBe(false);
    expect(pluginProvidesApprovalsPage([{ ...gatewayPage, displayName: "Gateway approvals" }])).toBe(false);
    expect(pluginProvidesApprovalsPage([{ ...gatewayPage, displayName: "Approvals" }])).toBe(true);
    expect(pluginProvidesApprovalsPage([{ ...gatewayPage, pluginKey: "acme.other", displayName: "  APPROVALS " }])).toBe(true);
    // Not a page, or a page with nowhere to go: not an approvals page.
    expect(pluginProvidesApprovalsPage([{ ...gatewayPage, type: "sidebar", displayName: "Approvals" }])).toBe(false);
    expect(pluginProvidesApprovalsPage([{ ...gatewayPage, displayName: "Approvals", routePath: "/" }])).toBe(false);
  });

  it("gives the mobile bar its company-prefixed path", () => {
    expect(pluginApprovalsPagePath([{ ...gatewayPage, displayName: "Approvals" }], "PAP")).toBe("/PAP/gateway-approvals");
    expect(pluginApprovalsPagePath([{ ...gatewayPage, displayName: "Gateway approvals" }], "PAP")).toBeNull();
  });

  it("takes the core Approvals row out of the primary list and puts Paperclip approvals first in Admin", () => {
    expect(simplePrimaryNav(false)).toBe(SIMPLE_PRIMARY_NAV);
    expect(simplePrimaryNav(true).map((item) => item.label)).toEqual(["Inbox", "Chat", "Tasks", "Agents"]);
    expect(simpleAdminNav(false)).toBe(SIMPLE_ADMIN_NAV);
    const admin = simpleAdminNav(true);
    expect(admin[0]).toMatchObject({ label: "Paperclip approvals", to: "/approvals" });
    expect(admin.slice(1)).toEqual(SIMPLE_ADMIN_NAV);
    expect(visibleSimpleAdminNav(new Set(), true, true)[0]?.id).toBe("paperclip-approvals");
    expect(isSimpleAdminPath("/approvals")).toBe(false);
    expect(isSimpleAdminPath("/approvals/abc", true)).toBe(true);
  });

  it("calls the core approvals page System approvals under a brand name", () => {
    expect(coreApprovalsLabel()).toBe("Paperclip approvals");
    const meta = document.createElement("meta");
    meta.setAttribute("name", "paperclip-brand-name");
    meta.setAttribute("content", "infiniagent");
    document.head.appendChild(meta);
    expect(coreApprovalsLabel()).toBe("System approvals");
    expect(simpleAdminNav(true)[0]).toMatchObject({ id: "paperclip-approvals", label: "System approvals", to: "/approvals" });
    expect(simpleAdminNav(true).map((item) => item.label).join(" ")).not.toContain("Paperclip");
  });
});
