import { useState, type ReactNode } from "react";
import { ChevronRight, Puzzle, SquarePen } from "lucide-react";
import { useLocation } from "@/lib/router";
import { PluginSlotOutlet, usePluginSlots } from "@/plugins/slots";
import { PluginLauncherOutlet } from "@/plugins/launchers";
import { useCoordinatorAttentionCount } from "@/hooks/useCoordinatorAttentionCount";
import { useAgentChatNavigation } from "@/hooks/useAgentChatNavigation";
import { useHiddenSettings } from "@/hooks/useHiddenSettings";
import {
  isSimpleAdminPath,
  pluginPageNavItems,
  pluginProvidesApprovalsPage,
  simplePrimaryNav,
  useCanSeeSimpleAdminNav,
  visibleSimpleAdminNav,
} from "@/lib/simple-nav";
import { useCompany } from "../context/CompanyContext";
import { useDialogActions } from "../context/DialogContext";
import { useInboxBadge } from "../hooks/useInboxBadge";
import { cn } from "../lib/utils";
import { SidebarCompanyMenu } from "./SidebarCompanyMenu";
import { SidebarNavItem } from "./SidebarNavItem";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { primarySidebarStyles } from "./primary-sidebar-styles";

const PLUGIN_SLOT_TYPES = ["page", "sidebar"] as const;

/**
 * The primary sidebar in simple navigation mode (PAPERCLIP_NAV_MODE=simple).
 * What it lists is defined in lib/simple-nav.ts; this component only renders
 * it with upstream's sidebar building blocks.
 */
export function SimpleSidebar({ children }: { children?: ReactNode }) {
  const { openNewIssue } = useDialogActions();
  const { selectedCompanyId, selectedCompany } = useCompany();
  const location = useLocation();
  const attentionCount = useCoordinatorAttentionCount(selectedCompanyId);
  const { approvals } = useInboxBadge(selectedCompanyId);
  const { chats } = useAgentChatNavigation();
  const unreadChats = chats.data?.filter((chat) => chat.isUnreadForMe).length ?? 0;
  const { hidden: hiddenSettings, loaded: hiddenSettingsLoaded } = useHiddenSettings();
  const showAdmin = useCanSeeSimpleAdminNav(selectedCompanyId);
  const { slots: pluginSlots } = usePluginSlots({
    slotTypes: [...PLUGIN_SLOT_TYPES],
    companyId: selectedCompanyId,
    enabled: !!selectedCompanyId,
  });
  // A plugin approvals page is the Approvals row; Paperclip's own page moves to Admin.
  const coreApprovalsInAdmin = pluginProvidesApprovalsPage(pluginSlots);
  const primaryItems = simplePrimaryNav(coreApprovalsInAdmin);
  const adminItems = visibleSimpleAdminNav(hiddenSettings, hiddenSettingsLoaded, coreApprovalsInAdmin);
  const pluginPages = pluginPageNavItems(pluginSlots, selectedCompany?.issuePrefix);
  // Collapsed by default; open when the page itself is an Admin destination.
  const [adminOpen, setAdminOpen] = useState(() =>
    isSimpleAdminPath(`/${location.pathname.split("/").slice(2).join("/")}`, coreApprovalsInAdmin),
  );
  const badges = { attention: attentionCount, approvals, chats: unreadChats };
  const pluginContext = {
    companyId: selectedCompanyId,
    companyPrefix: selectedCompany?.issuePrefix ?? null,
  };

  return (
    <aside data-nav-mode="simple" className={cn("w-full h-full min-h-0 flex flex-col", primarySidebarStyles.surface)}>
      <div className="flex h-(--sz-60px) shrink-0 items-center gap-1 px-3">
        <SidebarCompanyMenu />
      </div>

      <nav className={primarySidebarStyles.nav}>
        <div className={primarySidebarStyles.group}>
          <button
            type="button"
            onClick={() => openNewIssue()}
            data-slot="icon-button"
            className="flex items-center gap-2.5 mx-2 rounded-lg px-2 py-1.5 pointer-coarse:py-1 text-(length:--text-compact) font-medium text-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          >
            <SquarePen className="h-4 w-4 shrink-0" />
            <span className="truncate">New Task</span>
          </button>
          {primaryItems.map((item) => (
            <SidebarNavItem
              key={item.id}
              to={item.to}
              label={item.label}
              icon={item.icon}
              end={item.end}
              badge={item.badge ? badges[item.badge] : undefined}
              badgeLabel={
                item.badge === "approvals" ? "pending approvals" : item.badge === "chats" ? "unread chats" : item.badge ? "decisions" : undefined
              }
            />
          ))}
          {pluginPages.map((page) => (
            <SidebarNavItem key={page.key} to={page.to} label={page.label} icon={Puzzle} />
          ))}
          <PluginSlotOutlet
            slotTypes={["sidebar"]}
            context={pluginContext}
            className="flex flex-col gap-0.5"
            itemClassName="text-(length:--text-compact) font-medium"
            missingBehavior="placeholder"
          />
          <PluginLauncherOutlet
            placementZones={["sidebar"]}
            context={pluginContext}
            className="flex flex-col gap-0.5"
            itemClassName="text-(length:--text-compact) font-medium"
          />
        </div>

        <PluginSlotOutlet
          slotTypes={["sidebarPanel"]}
          context={pluginContext}
          className="flex flex-col gap-3"
          itemClassName="rounded-lg border border-border p-3"
          missingBehavior="placeholder"
        />

        {children}

        {showAdmin && adminItems.length > 0 ? (
          // Upstream's SidebarSection only expands from a hover-revealed caret;
          // here the whole labelled row is the toggle and the caret always shows.
          <Collapsible open={adminOpen} onOpenChange={setAdminOpen} className="mt-auto">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex w-[calc(100%-1rem)] items-center gap-2.5 mx-2 rounded-lg px-2 py-1.5 text-left text-(length:--text-nano) font-medium uppercase tracking-widest font-mono text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              >
                <ChevronRight className={cn("h-4 w-4 shrink-0 transition-transform", adminOpen && "rotate-90")} aria-hidden="true" />
                <span>Admin</span>
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className={cn(primarySidebarStyles.group, "mt-0.5")}>
              {adminItems.map((item) => (
                <SidebarNavItem key={item.id} to={item.to} label={item.label} icon={item.icon} end={item.end} />
              ))}
            </CollapsibleContent>
          </Collapsible>
        ) : null}
      </nav>
    </aside>
  );
}
