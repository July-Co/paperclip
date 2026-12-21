import { usePluginSlots } from "@/plugins/slots";
import { useCompany } from "@/context/CompanyContext";
import { useHiddenSettings } from "@/hooks/useHiddenSettings";
import {
  coreApprovalsLabel,
  isSimpleNav,
  pluginApprovalsPagePath,
  pluginPageNavItems,
  pluginProvidesApprovalsPage,
  simplePrimaryNav,
  useCanSeeSimpleAdminNav,
  visibleSimpleAdminNav,
  type SimpleNavItem,
} from "@/lib/simple-nav";

export interface SimpleNavDestination {
  key: string;
  label: string;
  /** Company-relative, or company-prefixed for plugin pages (as in the sidebar). */
  to: string;
  icon?: SimpleNavItem["icon"];
}

/**
 * Every destination the simple navigation offers this user, in sidebar order:
 * the primary rows (a plugin approvals page standing in for Approvals), routed
 * plugin pages, then the Admin rows when the user may see Admin. July fork; used
 * by the command palette so it offers nothing the navigation does not.
 */
export function useSimpleNavDestinations(enabled: boolean): SimpleNavDestination[] {
  const { selectedCompanyId, selectedCompany } = useCompany();
  const { hidden, loaded } = useHiddenSettings();
  const showAdmin = useCanSeeSimpleAdminNav(enabled ? selectedCompanyId : null);
  const { slots } = usePluginSlots({
    slotTypes: ["page", "sidebar"],
    companyId: selectedCompanyId,
    enabled: enabled && !!selectedCompanyId,
  });
  if (!enabled) return [];
  const coreApprovalsInAdmin = pluginProvidesApprovalsPage(slots);
  const approvalsPath = pluginApprovalsPagePath(slots, selectedCompany?.issuePrefix);
  const primary = simplePrimaryNav(false).map((item): SimpleNavDestination =>
    item.id === "approvals" && approvalsPath
      ? { key: item.id, label: item.label, to: approvalsPath, icon: item.icon }
      : { key: item.id, label: item.label, to: item.to, icon: item.icon });
  const pluginPages = pluginPageNavItems(slots, selectedCompany?.issuePrefix)
    .filter((page) => page.to !== approvalsPath)
    .map((page): SimpleNavDestination => ({ key: page.key, label: page.label, to: page.to }));
  const admin = showAdmin
    ? visibleSimpleAdminNav(hidden, loaded, coreApprovalsInAdmin).map((item): SimpleNavDestination => ({
      key: `admin:${item.id}`, label: item.label, to: item.to, icon: item.icon,
    }))
    : [];
  return [...primary, ...pluginPages, ...admin];
}

/**
 * The breadcrumb for Paperclip's own approvals page: "Approvals", or, in
 * simple mode once a plugin approvals page has taken that name, the same
 * label as its Admin row ("Paperclip approvals" / "System approvals").
 */
export function useCoreApprovalsPageLabel(): string {
  const simple = isSimpleNav();
  const { selectedCompanyId } = useCompany();
  const { slots } = usePluginSlots({
    slotTypes: ["page"],
    companyId: selectedCompanyId,
    enabled: simple && !!selectedCompanyId,
  });
  return simple && pluginProvidesApprovalsPage(slots) ? coreApprovalsLabel() : "Approvals";
}
