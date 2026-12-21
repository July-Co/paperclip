/**
 * July fork: PAPERCLIP_MEMBER_SCOPE=strict. Board users whose role in the
 * company is operator or viewer get 403 on the company's administration APIs:
 * the things the simple navigation lists under Admin (costs and budgets,
 * activity and audit, members and invites, company secrets, company settings,
 * routines, plugin management). Owners, admins, instance admins and the local
 * trusted board are unaffected, as are agents (their access is decided by the
 * authorization service) and a person's own secrets (`/me/user-secrets`).
 *
 * Unset (or any other value) the middleware does nothing, so every route keeps
 * upstream's checks. When set it only adds a denial in front of them; a request
 * it lets through still meets the route's own checks.
 *
 * See doc/JULY-FORK.md, "Access limits", for the route list and the per-role
 * before/after matrix.
 */
import type { Request, RequestHandler } from "express";
import { eq, or } from "drizzle-orm";
import type { Db } from "@paperclipai/db";
import {
  agents,
  companySecretProviderConfigs,
  companySecrets,
  invites,
  issues,
  routineTriggers,
  routines,
} from "@paperclipai/db";

export const COMPANY_ADMIN_REQUIRED_CODE = "company_admin_required";

export function memberScopeStrict(): boolean {
  return process.env.PAPERCLIP_MEMBER_SCOPE?.trim().toLowerCase() === "strict";
}

type Area = "costs" | "activity" | "members" | "secrets" | "settings" | "routines" | "plugins";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Company-scoped administration routes: [area, pattern capturing the company id, methods (all when absent)]. */
const COMPANY_ROUTES: Array<[Area, RegExp, Set<string>?]> = [
  ["costs", /^\/companies\/([^/]+)\/(?:costs|budgets|budget-incidents|accounting|cost-events|finance-events)(?:\/|$)/],
  ["activity", /^\/companies\/([^/]+)\/(?:activity|audit|timeline)(?:\/|$)/],
  ["members", /^\/companies\/([^/]+)\/(?:members|invites|join-requests|openclaw\/invite-prompt)(?:\/|$)/],
  ["secrets", /^\/companies\/([^/]+)\/(?:secrets|secret-providers|secret-provider-configs|secret-proposals|user-secret-definitions)(?:\/|$)/],
  ["settings", /^\/companies\/([^/]+)\/?$/, new Set(["PATCH", "PUT", "POST", "DELETE"])],
  ["settings", /^\/companies\/([^/]+)\/(?:branding|archive|export|exports|imports|prompt-injection-prevention)(?:\/|$)/],
  ["routines", /^\/companies\/([^/]+)\/routines(?:\/|$)/],
  ["plugins", /^\/plugins\/[^/]+\/companies\/([^/]+)\/local-folders(?:\/|$)/],
];

type Resolver = (db: Db, id: string) => Promise<string | null>;
const first = (rows: Array<{ companyId: string | null }>) => rows[0]?.companyId ?? null;
const routineCompany: Resolver = async (db, id) => UUID.test(id)
  ? first(await db.select({ companyId: routines.companyId }).from(routines).where(eq(routines.id, id)).limit(1)) : null;
const routineTriggerCompany: Resolver = async (db, id) => UUID.test(id)
  ? first(await db.select({ companyId: routineTriggers.companyId }).from(routineTriggers).where(eq(routineTriggers.id, id)).limit(1)) : null;
const secretCompany: Resolver = async (db, id) => UUID.test(id)
  ? first(await db.select({ companyId: companySecrets.companyId }).from(companySecrets).where(eq(companySecrets.id, id)).limit(1)) : null;
const providerConfigCompany: Resolver = async (db, id) => UUID.test(id)
  ? first(await db.select({ companyId: companySecretProviderConfigs.companyId }).from(companySecretProviderConfigs)
    .where(eq(companySecretProviderConfigs.id, id)).limit(1)) : null;
const inviteCompany: Resolver = async (db, id) => UUID.test(id)
  ? first(await db.select({ companyId: invites.companyId }).from(invites).where(eq(invites.id, id)).limit(1)) : null;
const agentCompany: Resolver = async (db, id) => UUID.test(id)
  ? first(await db.select({ companyId: agents.companyId }).from(agents).where(eq(agents.id, id)).limit(1)) : null;
const issueCompany: Resolver = async (db, ref) => first(await db.select({ companyId: issues.companyId }).from(issues)
  .where(UUID.test(ref) ? or(eq(issues.id, ref), eq(issues.identifier, ref)) : eq(issues.identifier, ref.toUpperCase())).limit(1));

/**
 * Administration routes addressed by a record id: [area, pattern capturing the id, resolver, methods].
 * GET /routines/:id stays open: a task created by a routine shows its origin.
 */
const RECORD_ROUTES: Array<[Area, RegExp, Resolver, Set<string>?]> = [
  ["routines", /^\/routines\/([^/]+)\/.+/, routineCompany],
  ["routines", /^\/routines\/([^/]+)\/?$/, routineCompany, new Set(["PATCH", "PUT", "POST", "DELETE"])],
  ["routines", /^\/routine-triggers\/(?!public\/)([^/]+)(?:\/|$)/, routineTriggerCompany],
  ["secrets", /^\/secrets\/([^/]+)(?:\/|$)/, secretCompany],
  ["secrets", /^\/secret-provider-configs\/([^/]+)(?:\/|$)/, providerConfigCompany],
  ["members", /^\/invites\/([^/]+)\/revoke\/?$/, inviteCompany],
  ["costs", /^\/agents\/([^/]+)\/budgets(?:\/|$)/, agentCompany],
  ["costs", /^\/issues\/([^/]+)\/cost-summary\/?$/, issueCompany],
];

/**
 * Instance-level plugin management (listing, installing, configuring,
 * enabling, health, logs, jobs). Plugin UI contributions, bridges, actions,
 * data, streams, dashboards and webhooks stay open: they are how plugin pages
 * work for everyone.
 */
const PLUGIN_MANAGEMENT = /^\/plugins(?:\/?$|\/(?:examples|install)\/?$|\/[^/]+\/?$|\/[^/]+\/(?:enable|disable|health|logs|upgrade|config|jobs)(?:\/|$))/;
const PLUGIN_OPEN_SEGMENTS = new Set(["ui-contributions", "tools"]);

type BoardActor = Request["actor"];

function isCompanyAdmin(actor: BoardActor, companyId: string) {
  const membership = actor.memberships?.find((item) => item.companyId === companyId && item.status === "active");
  return membership?.membershipRole === "owner" || membership?.membershipRole === "admin";
}

function deny(res: Parameters<RequestHandler>[1], area: Area) {
  res.status(403).json({
    error: "Company admin access required",
    code: COMPANY_ADMIN_REQUIRED_CODE,
    details: { area },
  });
}

export function memberScopeGuard(db: Db): RequestHandler {
  return (req, res, next) => {
    if (!memberScopeStrict()) return next();
    const actor = req.actor;
    if (actor?.type !== "board" || actor.source === "local_implicit" || actor.isInstanceAdmin) return next();
    const path = req.path;
    const method = req.method.toUpperCase();

    for (const [area, pattern, methods] of COMPANY_ROUTES) {
      const match = pattern.exec(path);
      if (!match || (methods && !methods.has(method))) continue;
      if (method === "OPTIONS") return next();
      const companyId = decodeURIComponent(match[1]!);
      // Not a member at all: leave the route's own 403/404 to answer.
      if (!(actor.companyIds ?? []).includes(companyId)) return next();
      return isCompanyAdmin(actor, companyId) ? next() : deny(res, area);
    }

    const pluginMatch = PLUGIN_MANAGEMENT.exec(path);
    const pluginSegment = path.split("/")[2];
    if (pluginMatch && !(pluginSegment && PLUGIN_OPEN_SEGMENTS.has(pluginSegment))) {
      // Plugins are instance-wide: an owner or admin of any company may look; writes are instance-admin only upstream.
      const anyAdmin = (actor.memberships ?? []).some((item) =>
        item.status === "active" && (item.membershipRole === "owner" || item.membershipRole === "admin"));
      return anyAdmin ? next() : deny(res, "plugins");
    }

    for (const [area, pattern, resolve, methods] of RECORD_ROUTES) {
      const match = pattern.exec(path);
      if (!match || (methods && !methods.has(method))) continue;
      resolve(db, decodeURIComponent(match[1]!)).then((companyId) => {
        if (!companyId || !(actor.companyIds ?? []).includes(companyId) || isCompanyAdmin(actor, companyId)) next();
        else deny(res, area);
      }, next);
      return;
    }
    next();
  };
}

/** Dashboard summary for an operator/viewer under strict scope: spend and budget figures zeroed. */
export function redactDashboardSpendForMember<T extends { costs?: Record<string, number> }>(req: Request, companyId: string, summary: T): T {
  if (!memberScopeStrict()) return summary;
  const actor = req.actor;
  if (actor?.type !== "board" || actor.source === "local_implicit" || actor.isInstanceAdmin || isCompanyAdmin(actor, companyId)) return summary;
  if (!summary.costs) return summary;
  return { ...summary, costs: Object.fromEntries(Object.keys(summary.costs).map((key) => [key, 0])) } as T;
}
