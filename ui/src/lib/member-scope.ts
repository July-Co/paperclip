/**
 * What the UI leaves out for a member whom the server's
 * PAPERCLIP_MEMBER_SCOPE=strict refuses company administration
 * (server/src/middleware/july-member-scope.ts; July fork). The server tells
 * the UI with `<meta name="paperclip-member-scope" content="strict">`, read by
 * `memberScope()`. With the setting off every helper here answers "nothing
 * left out" and upstream's pages render unchanged.
 *
 * "Limited member": a board user who is not an owner or admin of the company
 * (operator, viewer, or no membership), not an instance admin, and not the
 * local trusted board: the same rule as the simple navigation's Admin section
 * (`canSeeSimpleAdminNav`) and as the server guard. Judged from the board
 * access snapshot (`GET /api/cli-auth/me`); until it loads a member counts as
 * limited, so nothing refused flashes up. Display only: the server checks
 * every request.
 */
import { useQuery } from "@tanstack/react-query";
import { accessApi, type CurrentBoardAccess } from "@/api/access";
import type { AgentLocalDetailView } from "@/pages/agent-detail-navigation";
import { memberScope } from "./product-branding";
import { queryKeys } from "./queryKeys";
import { canSeeSimpleAdminNav } from "./simple-nav";

export function isMemberScopeStrict(): boolean {
  return memberScope() === "strict";
}

export interface MemberScopeLimits {
  /** The access snapshot has loaded (always true with the setting off). */
  known: boolean;
  /** The server refuses this user the company's administration areas. */
  limited: boolean;
  /**
   * A limited member whose role is viewer: upstream gives viewers no agent
   * grants (`agents:create`, `agents:configure`), so creating or
   * configuring an agent is refused too. Unknown snapshot counts as viewer.
   */
  viewer: boolean;
}

const UNLIMITED: MemberScopeLimits = { known: true, limited: false, viewer: false };

export function memberScopeLimits(
  companyId: string | null | undefined,
  boardAccess: CurrentBoardAccess | undefined,
): MemberScopeLimits {
  if (!isMemberScopeStrict()) return UNLIMITED;
  if (canSeeSimpleAdminNav(companyId, boardAccess)) return UNLIMITED;
  const known = Boolean(companyId && boardAccess);
  const role = boardAccess?.memberships?.find(
    (item) => item.companyId === companyId && item.status === "active",
  )?.membershipRole;
  const hasAgentGrants = role === "operator" || role === "member";
  return { known, limited: true, viewer: !hasAgentGrants };
}

export function useMemberScopeLimits(companyId: string | null | undefined): MemberScopeLimits {
  const strict = isMemberScopeStrict();
  const boardAccess = useQuery({
    queryKey: queryKeys.access.currentBoardAccess,
    queryFn: () => accessApi.getCurrentBoardAccess(),
    enabled: strict && !!companyId,
    staleTime: 30_000,
  });
  return memberScopeLimits(companyId, boardAccess.data);
}

/**
 * Agent page sections a limited member is refused: the agent's activity
 * (company activity and audit), costs and budgets. Runs stay.
 */
export const LIMITED_MEMBER_HIDDEN_AGENT_VIEWS: ReadonlySet<AgentLocalDetailView> = new Set([
  "activity",
  "costs",
  "budgets",
]);

/** And for a viewer, the configuration sections (no `agents:configure`). */
export const VIEWER_HIDDEN_AGENT_VIEWS: ReadonlySet<AgentLocalDetailView> = new Set([
  ...LIMITED_MEMBER_HIDDEN_AGENT_VIEWS,
  "instructions",
  "runtime",
  "secrets",
  "permissions",
  "advanced",
]);

const NO_HIDDEN_AGENT_VIEWS: ReadonlySet<AgentLocalDetailView> = new Set();

export function hiddenAgentViews(limits: MemberScopeLimits): ReadonlySet<AgentLocalDetailView> {
  if (!limits.limited) return NO_HIDDEN_AGENT_VIEWS;
  return limits.viewer ? VIEWER_HIDDEN_AGENT_VIEWS : LIMITED_MEMBER_HIDDEN_AGENT_VIEWS;
}

/**
 * Settings pages (settings-visibility keys, as in PAPERCLIP_HIDDEN_SETTINGS) a
 * limited member can use: their own profile and their own secrets ("My
 * secrets"). Pages that plugins add stay too (plugin UI is open under the
 * member scope). General and Connections (company settings, company-wide
 * connections and prompt-injection settings; they have no key), Members,
 * Environments, Access, Export, Import, Experimental, System plugins and
 * Adapters are refused or instance-admin pages.
 */
export const LIMITED_MEMBER_SETTINGS_PAGES: ReadonlySet<string> = new Set(["instance.profile", "company.secrets"]);

export function limitedMemberSeesSettingsPage(pageKey: string | undefined): boolean {
  return pageKey !== undefined && LIMITED_MEMBER_SETTINGS_PAGES.has(pageKey);
}

/** Where "My secrets" opens: the Secrets page on its personal tab. Company-relative. */
export const MY_SECRETS_PATH = "/company/settings/secrets?tab=my-secrets";
