// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import type { CurrentBoardAccess } from "@/api/access";
import {
  LIMITED_MEMBER_HIDDEN_AGENT_VIEWS,
  MY_SECRETS_PATH,
  VIEWER_HIDDEN_AGENT_VIEWS,
  hiddenAgentViews,
  isMemberScopeStrict,
  limitedMemberSeesSettingsPage,
  memberScopeLimits,
} from "./member-scope";
import { memberScope } from "./product-branding";

function access(role: "owner" | "admin" | "operator" | "viewer" | "member" | null, overrides: Partial<CurrentBoardAccess> = {}): CurrentBoardAccess {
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

function setStrict() {
  const meta = document.createElement("meta");
  meta.setAttribute("name", "paperclip-member-scope");
  meta.setAttribute("content", "strict");
  document.head.appendChild(meta);
}

describe("member scope (July fork)", () => {
  afterEach(() => {
    document.head.querySelectorAll('meta[name="paperclip-member-scope"]').forEach((meta) => meta.remove());
  });

  it("is upstream unless the server says strict", () => {
    expect(memberScope()).toBe("upstream");
    expect(isMemberScopeStrict()).toBe(false);
    setStrict();
    expect(memberScope()).toBe("strict");
    expect(isMemberScopeStrict()).toBe(true);
  });

  it("limits nobody with the setting off, whatever the role or snapshot", () => {
    for (const boardAccess of [access("viewer"), access("operator"), access(null), undefined]) {
      expect(memberScopeLimits("company-1", boardAccess)).toEqual({ known: true, limited: false, viewer: false });
    }
    expect(hiddenAgentViews(memberScopeLimits("company-1", access("viewer"))).size).toBe(0);
  });

  it("leaves owners, admins, instance admins and the local board unlimited under strict", () => {
    setStrict();
    for (const boardAccess of [
      access("owner"),
      access("admin"),
      access(null, { isInstanceAdmin: true }),
      access(null, { source: "local_implicit" }),
    ]) {
      expect(memberScopeLimits("company-1", boardAccess).limited).toBe(false);
    }
  });

  it("limits operators and viewers under strict, and marks viewers", () => {
    setStrict();
    expect(memberScopeLimits("company-1", access("operator"))).toEqual({ known: true, limited: true, viewer: false });
    expect(memberScopeLimits("company-1", access("member"))).toEqual({ known: true, limited: true, viewer: false });
    expect(memberScopeLimits("company-1", access("viewer"))).toEqual({ known: true, limited: true, viewer: true });
    // An owner elsewhere is still limited here.
    const ownerElsewhere = access("operator", {
      memberships: [
        { companyId: "company-1", membershipRole: "operator", status: "active" },
        { companyId: "company-2", membershipRole: "owner", status: "active" },
      ],
    });
    expect(memberScopeLimits("company-1", ownerElsewhere).limited).toBe(true);
    expect(memberScopeLimits("company-2", ownerElsewhere).limited).toBe(false);
  });

  it("counts an unknown snapshot as limited (nothing refused flashes up) but not yet known", () => {
    setStrict();
    expect(memberScopeLimits("company-1", undefined)).toEqual({ known: false, limited: true, viewer: true });
    expect(memberScopeLimits(null, access("owner"))).toMatchObject({ known: false, limited: true });
  });

  it("hides the agent's activity, costs and budgets, and for viewers its configuration", () => {
    setStrict();
    expect([...hiddenAgentViews(memberScopeLimits("company-1", access("operator")))].sort())
      .toEqual(["activity", "budgets", "costs"]);
    expect(hiddenAgentViews(memberScopeLimits("company-1", access("operator")))).toBe(LIMITED_MEMBER_HIDDEN_AGENT_VIEWS);
    const viewer = hiddenAgentViews(memberScopeLimits("company-1", access("viewer")));
    expect(viewer).toBe(VIEWER_HIDDEN_AGENT_VIEWS);
    for (const view of ["instructions", "runtime", "secrets", "permissions", "advanced", "costs"] as const) {
      expect(viewer.has(view)).toBe(true);
    }
    expect(viewer.has("runs")).toBe(false);
    expect(viewer.has("overview")).toBe(false);
  });

  it("lets a limited member see only their profile and their secrets among the built-in settings pages", () => {
    expect(limitedMemberSeesSettingsPage("instance.profile")).toBe(true);
    expect(limitedMemberSeesSettingsPage("company.secrets")).toBe(true);
    for (const key of [undefined, "company.members", "instance.access", "instance.plugins", "company.export", "company.import", "instance.environments"]) {
      expect(limitedMemberSeesSettingsPage(key)).toBe(false);
    }
    expect(MY_SECRETS_PATH).toBe("/company/settings/secrets?tab=my-secrets");
  });
});
