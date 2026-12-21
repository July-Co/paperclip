/**
 * The "simple" navigation (July fork): a short, fixed primary list and one
 * role-gated Admin section, chosen by the operator with PAPERCLIP_NAV_MODE=simple
 * on the server (delivered as a meta tag, read by `navMode()`). With the
 * variable unset every helper here is inert and upstream's navigation renders
 * unchanged.
 *
 * This module is the single definition of what simple mode shows. The render
 * sites (Sidebar, MobileBottomNav, the settings navigation, the account and
 * organization menus) only ask `isSimpleNav()` and read these lists. Anything
 * upstream's navigation offers that is in neither list is deliberately not
 * reachable from navigation in simple mode; its routes stay registered.
 */
import { useQuery } from "@tanstack/react-query";
import {
  CircleCheck,
  DollarSign,
  History,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Package,
  Repeat,
  Settings,
  ShieldCheck,
  Unplug,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { PluginUiSlotType } from "@paperclipai/shared";
import { accessApi, type CurrentBoardAccess } from "@/api/access";
import { INSTANCE_SETTINGS_PATH_PREFIX } from "./instance-settings";
import { navMode } from "./product-branding";
import { queryKeys } from "./queryKeys";

export function isSimpleNav(): boolean {
  return navMode() === "simple";
}

/** Where simple mode lands: the Inbox ("what needs me"). Company-relative. */
export const SIMPLE_NAV_HOME_PATH = "/decisions";

export interface SimpleNavItem {
  id: string;
  label: string;
  /** Company-relative; the router adds the company prefix. */
  to: string;
  icon: LucideIcon;
  /** Match the path exactly, so a parent row stays unlit on its children. */
  end?: boolean;
  /** Which count the row shows. */
  badge?: "attention" | "approvals";
  /** PAPERCLIP_HIDDEN_SETTINGS key: an operator-hidden page stays hidden here too. */
  hiddenKey?: string;
}

/**
 * Primary navigation, in this order, for everyone. Existing pages and
 * existing labels only: Inbox is the coordinator's "what needs me" page
 * (upstream's default shell also calls it Inbox).
 */
export const SIMPLE_PRIMARY_NAV: readonly SimpleNavItem[] = [
  { id: "inbox", label: "Inbox", to: SIMPLE_NAV_HOME_PATH, icon: Inbox, badge: "attention" },
  { id: "tasks", label: "Tasks", to: "/issues", icon: CircleCheck },
  { id: "agents", label: "Agents", to: "/agents", icon: Users },
  { id: "approvals", label: "Approvals", to: "/approvals", icon: ShieldCheck, badge: "approvals" },
];

/** The collapsed Admin section: company owners and admins, and instance admins. */
export const SIMPLE_ADMIN_NAV: readonly SimpleNavItem[] = [
  { id: "dashboard", label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
  { id: "costs", label: "Costs", to: "/activity/costs", icon: DollarSign },
  { id: "activity", label: "Activity", to: "/activity", icon: History, end: true },
  { id: "routines", label: "Routines", to: "/routines", icon: Repeat },
  { id: "artifacts", label: "Artifacts", to: "/artifacts", icon: Package },
  { id: "members", label: "Members", to: "/company/settings/members", icon: Users, hiddenKey: "company.members" },
  { id: "secrets", label: "Secrets", to: "/company/settings/secrets", icon: KeyRound, hiddenKey: "company.secrets" },
  {
    id: "plugins",
    label: "Plugins",
    to: `${INSTANCE_SETTINGS_PATH_PREFIX}/plugins`,
    icon: Unplug,
    hiddenKey: "instance.plugins",
  },
  { id: "settings", label: "Settings", to: "/company/settings", icon: Settings, end: true },
];

/**
 * Settings pages (keys of the shared settings-visibility registry) that simple
 * mode leaves out of the settings navigation: local execution environments,
 * local agent adapters, experimental toggles, and company package
 * import/export. Navigation only: unlike PAPERCLIP_HIDDEN_SETTINGS, the routes
 * and APIs stay live.
 */
export const SIMPLE_NAV_HIDDEN_SETTINGS: ReadonlySet<string> = new Set([
  "instance.environments",
  "instance.adapters",
  "instance.experimental",
  "company.import",
  "company.export",
]);

export function simpleNavHidesSetting(key: string): boolean {
  return isSimpleNav() && SIMPLE_NAV_HIDDEN_SETTINGS.has(key);
}

/**
 * Whether the board sees the Admin section for `companyId`: an active owner
 * or admin membership, an instance admin, or the trusted local board (which
 * owns everything in local_trusted mode). Same rule as
 * `canBoardConfirmOwnerStop`; false while the access snapshot is unknown.
 * Navigation only: the server still checks every request.
 */
export function canSeeSimpleAdminNav(
  companyId: string | null | undefined,
  boardAccess: CurrentBoardAccess | undefined,
): boolean {
  if (!companyId || !boardAccess) return false;
  if (boardAccess.source === "local_implicit" || boardAccess.isInstanceAdmin) return true;
  const membership = boardAccess.memberships?.find(
    (item) => item.companyId === companyId && item.status === "active",
  );
  return membership?.membershipRole === "owner" || membership?.membershipRole === "admin";
}

export function useCanSeeSimpleAdminNav(companyId: string | null | undefined): boolean {
  const boardAccess = useQuery({
    queryKey: queryKeys.access.currentBoardAccess,
    queryFn: () => accessApi.getCurrentBoardAccess(),
    enabled: !!companyId,
    staleTime: 30_000,
  });
  return canSeeSimpleAdminNav(companyId, boardAccess.data);
}

/** Admin rows minus the pages the operator hid (none until the policy is known). */
export function visibleSimpleAdminNav(hidden: ReadonlySet<string>, hiddenLoaded: boolean): SimpleNavItem[] {
  return SIMPLE_ADMIN_NAV.filter((item) => !item.hiddenKey || (hiddenLoaded && !hidden.has(item.hiddenKey)));
}

/** True when a company-relative path belongs to an Admin destination. */
export function isSimpleAdminPath(companyPath: string): boolean {
  const path = companyPath.replace(/\/+$/, "") || "/";
  return SIMPLE_ADMIN_NAV.some((item) => path === item.to || path.startsWith(`${item.to}/`));
}

interface PluginSlotLike {
  type: PluginUiSlotType;
  id: string;
  pluginKey: string;
  displayName: string;
  routePath?: string | null;
}

export interface SimplePluginPageItem {
  key: string;
  label: string;
  to: string;
}

/**
 * Nav rows for plugin pages. Upstream lists a plugin page only if the plugin
 * also contributes a `sidebar` slot; simple mode lists every routed page, so
 * a plugin that only registers a page (the infiniagent approvals plugin) is
 * still reachable. A plugin that has its own sidebar slot links its pages
 * itself and gets no extra row. The company prefix is written out because a
 * plugin route's first segment is otherwise read as a company prefix.
 */
export function pluginPageNavItems(
  slots: readonly PluginSlotLike[],
  companyPrefix: string | null | undefined,
): SimplePluginPageItem[] {
  const pluginsWithSidebar = new Set(
    slots.filter((slot) => slot.type === "sidebar").map((slot) => slot.pluginKey),
  );
  const items: SimplePluginPageItem[] = [];
  for (const slot of slots) {
    if (slot.type !== "page" || pluginsWithSidebar.has(slot.pluginKey)) continue;
    const routePath = slot.routePath?.replace(/^\/+|\/+$/g, "");
    if (!routePath) continue;
    const to = companyPrefix ? `/${companyPrefix}/${routePath}` : `/${routePath}`;
    items.push({ key: `${slot.pluginKey}:${slot.id}`, label: slot.displayName, to });
  }
  return items;
}
