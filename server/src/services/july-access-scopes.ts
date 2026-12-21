/**
 * July fork: opt-in access limits, each behind its own server env var. With
 * the variables unset every export here is inert and authorization behaves
 * exactly as upstream (see doc/JULY-FORK.md, "Access limits").
 *
 * - PAPERCLIP_AGENT_SCOPE=own: an agent actor (agent key or run JWT, and
 *   Paperclip's own machinery acting as that agent) reads, lists, comments on
 *   and changes only its own work. See `decideAgentOwnScope`.
 * - PAPERCLIP_AGENT_VISIBILITY=enforced: an agent whose authorization policy
 *   marks it private is visible only to company owners/admins, instance
 *   admins and users holding a task-assignment grant that names it. See
 *   `decideBoardAgentVisibility`.
 *
 * Both only ever narrow a decision: they return a denial or `null` ("no
 * opinion, continue with upstream's rules"), never an allow.
 */
import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@paperclipai/db";
import { agents, companyMemberships, issueAccessGrants, issues, principalPermissionGrants } from "@paperclipai/db";
import { readOncePerRequest } from "./authorization-read-scope.js";
import type {
  AuthorizationAction,
  AuthorizationActor,
  AuthorizationDecision,
  AuthorizationResource,
} from "./authorization.js";

type DbLike = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

export function agentScopeMode(): "own" | "standard" {
  return process.env.PAPERCLIP_AGENT_SCOPE?.trim().toLowerCase() === "own" ? "own" : "standard";
}

export function agentVisibilityEnforced(): boolean {
  return process.env.PAPERCLIP_AGENT_VISIBILITY?.trim().toLowerCase() === "enforced";
}

function denyDecision(
  action: AuthorizationAction,
  reason: AuthorizationDecision["reason"],
  explanation: string,
): AuthorizationDecision {
  return { allowed: false, action, reason, explanation };
}

// ---------------------------------------------------------------------------
// PAPERCLIP_AGENT_SCOPE=own
// ---------------------------------------------------------------------------
//
// "Own work" O = tasks assigned to the agent, plus chats (agent conversations)
// it is the agent of. What the agent may do:
//
//   read, list, comment   O, the direct sub-tasks of O, and the direct parent
//                         of each task in O. A sub-task is how the agent hands
//                         part of its work on and checks on it; the parent is
//                         the context its task came from and where upstream's
//                         "direct parent report" comment goes.
//   change (issue:mutate) O, and unassigned direct sub-tasks of O (a sub-task
//                         the agent just created and has not handed on yet).
//                         Never a task assigned to another agent or a person,
//                         idle or not.
//   assign / create       a sub-task under a task in O (for itself or another
//                         agent), or re-assign a task it may change. Not a new
//                         top-level task.
//   agents                only itself (agent:read, agent:wake).
//   company-wide views    none (company_scope:read: activity, costs, search,
//                         timeline, run telemetry), as for task-bridge keys
//                         and low-trust runs.
//
// Everything else (projects, secrets catalog, decisions, its own config) is
// left to upstream's rules.

type OwnScopeIssueRow = {
  id: string;
  companyId: string;
  parentId: string | null;
  assigneeAgentId: string | null;
  assigneeUserId: string | null;
  conversationAgentId: string | null;
};

async function loadOwnScopeIssue(db: DbLike, issueId: string): Promise<OwnScopeIssueRow | null> {
  return readOncePerRequest(`july-own-issue:${issueId}`, () => db
    .select({
      id: issues.id,
      companyId: issues.companyId,
      parentId: issues.parentId,
      assigneeAgentId: issues.assigneeAgentId,
      assigneeUserId: issues.assigneeUserId,
      conversationAgentId: issues.conversationAgentId,
    })
    .from(issues)
    .where(eq(issues.id, issueId))
    .then((rows) => rows[0] ?? null));
}

function isOwnIssue(issue: OwnScopeIssueRow, agentId: string) {
  return issue.assigneeAgentId === agentId || issue.conversationAgentId === agentId;
}

async function parentIsOwn(db: DbLike, issue: OwnScopeIssueRow, agentId: string) {
  if (!issue.parentId) return false;
  const parent = await loadOwnScopeIssue(db, issue.parentId);
  return Boolean(parent && parent.companyId === issue.companyId && isOwnIssue(parent, agentId));
}

async function hasOwnChild(db: DbLike, issue: OwnScopeIssueRow, agentId: string) {
  const rows = await db
    .select({ id: issues.id })
    .from(issues)
    .where(and(
      eq(issues.companyId, issue.companyId),
      eq(issues.parentId, issue.id),
      or(eq(issues.assigneeAgentId, agentId), eq(issues.conversationAgentId, agentId)),
    ))
    .limit(1);
  return rows.length > 0;
}

async function canReadUnderOwnScope(db: DbLike, issue: OwnScopeIssueRow, agentId: string) {
  return isOwnIssue(issue, agentId) || await parentIsOwn(db, issue, agentId) || await hasOwnChild(db, issue, agentId);
}

async function canChangeUnderOwnScope(db: DbLike, issue: OwnScopeIssueRow, agentId: string) {
  if (isOwnIssue(issue, agentId)) return true;
  return !issue.assigneeAgentId && !issue.assigneeUserId && await parentIsOwn(db, issue, agentId);
}

/** Null when the rule does not apply or has no objection; a denial otherwise. */
export async function decideAgentOwnScope(input: {
  db: DbLike;
  actor: AuthorizationActor;
  actorAgentId: string;
  action: AuthorizationAction;
  resource: AuthorizationResource;
}): Promise<AuthorizationDecision | null> {
  if (agentScopeMode() !== "own" || input.actor.type !== "agent") return null;
  const { db, actorAgentId: agentId, action, resource } = input;
  const denyOwn = (explanation: string) => denyDecision(action, "deny_scope", explanation);

  if (action === "company_scope:read") {
    return denyOwn("This agent is limited to its own tasks (PAPERCLIP_AGENT_SCOPE=own) and cannot read company-wide views.");
  }
  if (action === "agent:read" || action === "agent:wake") {
    return resource.type === "agent" && resource.agentId === agentId
      ? null
      : denyOwn("This agent is limited to its own tasks (PAPERCLIP_AGENT_SCOPE=own) and can read only its own agent record.");
  }

  const isRead = action === "issue:read" || action === "issue:comment";
  const isChange = action === "issue:mutate";
  const isAssign = action === "tasks:assign" || action === "project:write_workspace";
  if (!isRead && !isChange && !isAssign) return null;
  if (resource.type !== "issue") return denyOwn("Task access requires a task.");

  if (resource.issueId) {
    const issue = await loadOwnScopeIssue(db, resource.issueId);
    if (!issue || issue.companyId !== resource.companyId) return denyOwn("Task not found.");
    if (isRead) {
      return await canReadUnderOwnScope(db, issue, agentId)
        ? null
        : denyOwn("This agent is limited to its own tasks (PAPERCLIP_AGENT_SCOPE=own).");
    }
    if (await canChangeUnderOwnScope(db, issue, agentId)) return null;
    // Re-using a sub-task it created (idempotent create) is an assignment
    // decision on a task under its own; the change itself still needs issue:mutate.
    if (isAssign && await parentIsOwn(db, issue, agentId)) return null;
    return denyOwn("This agent is limited to its own tasks (PAPERCLIP_AGENT_SCOPE=own) and cannot change another agent's or a person's task.");
  }

  if (isAssign && resource.parentIssueId) {
    const parent = await loadOwnScopeIssue(db, resource.parentIssueId);
    return parent && parent.companyId === resource.companyId && isOwnIssue(parent, agentId)
      ? null
      : denyOwn("This agent is limited to its own tasks (PAPERCLIP_AGENT_SCOPE=own) and can create sub-tasks only under them.");
  }
  return denyOwn("This agent is limited to its own tasks (PAPERCLIP_AGENT_SCOPE=own).");
}

/** The SQL form of the read rule, ANDed into every task list/search query. */
export function agentOwnScopeIssueSqlCondition(actor: AuthorizationActor): SQL<boolean> | null {
  if (agentScopeMode() !== "own" || actor.type !== "agent" || !actor.agentId) return null;
  const me = actor.agentId;
  return sql<boolean>`coalesce(${issues.assigneeAgentId} = ${me} or ${issues.conversationAgentId} = ${me}
    or exists (select 1 from issues july_own_parent where july_own_parent.id = ${issues.parentId}
      and july_own_parent.company_id = ${issues.companyId}
      and (july_own_parent.assignee_agent_id = ${me} or july_own_parent.conversation_agent_id = ${me}))
    or exists (select 1 from issues july_own_child where july_own_child.parent_id = ${issues.id}
      and july_own_child.company_id = ${issues.companyId}
      and (july_own_child.assignee_agent_id = ${me} or july_own_child.conversation_agent_id = ${me})), false)`;
}

// ---------------------------------------------------------------------------
// PAPERCLIP_AGENT_VISIBILITY=enforced
// ---------------------------------------------------------------------------
//
// An agent is private when its permissions.authorizationPolicy says
// agentVisibility.mode = "private" (or agentVisibility.hiddenFromDefaultDirectory
// = true): the same fields upstream already reads to restrict assignment.
// A board user sees a private agent when they are an owner/admin of its
// company, an instance admin (or the local trusted board), or hold a
// tasks:assign / tasks:assign_scope grant whose scope names the agent
// (assigneeAgentIds, agentIds, targetAgentIds, "agent:<id>" in allow, or a
// manager subtree containing it). A role default (unscoped) tasks:assign grant
// does not count: it names nobody.
//
// For everyone else the agent is not listed, reads by id as 404, cannot be
// assigned work or chatted with, and tasks assigned to it are hidden unless the
// user created them, is their assignee, responsible user or chat user, or holds
// an explicit task access grant.

type ScopeAllowsFn = (
  db: DbLike,
  companyId: string,
  grantScope: Record<string, unknown> | null,
  requestedScope: Record<string, unknown> | null | undefined,
  options?: { requireStructuredScope?: boolean },
) => Promise<boolean>;

function readRecord(value: unknown, key: string): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const inner = (value as Record<string, unknown>)[key];
  return inner && typeof inner === "object" && !Array.isArray(inner) ? inner as Record<string, unknown> : null;
}

export function isPrivateAgentPermissions(permissions: unknown): boolean {
  const visibility = readRecord(readRecord(permissions, "authorizationPolicy"), "agentVisibility");
  return visibility?.mode === "private" || visibility?.hiddenFromDefaultDirectory === true;
}

/**
 * Private agents the user may not see, across the companies the user belongs
 * to. Read once per request; empty (and cheap) when no company has a private
 * agent.
 */
async function hiddenPrivateAgentIds(db: DbLike, userId: string, scopeAllows: ScopeAllowsFn): Promise<Set<string>> {
  return readOncePerRequest(`july-hidden-agents:${userId}`, async () => {
    const memberships = await db
      .select({ companyId: companyMemberships.companyId, role: companyMemberships.membershipRole })
      .from(companyMemberships)
      .where(and(
        eq(companyMemberships.principalType, "user"),
        eq(companyMemberships.principalId, userId),
        eq(companyMemberships.status, "active"),
      ));
    const restrictedCompanyIds = memberships
      .filter((membership) => membership.role !== "owner" && membership.role !== "admin")
      .map((membership) => membership.companyId);
    if (restrictedCompanyIds.length === 0) return new Set<string>();
    const privateAgents = await db
      .select({ id: agents.id, companyId: agents.companyId })
      .from(agents)
      .where(and(
        inArray(agents.companyId, restrictedCompanyIds),
        sql`(${agents.permissions}->'authorizationPolicy'->'agentVisibility'->>'mode' = 'private'
          or ${agents.permissions}->'authorizationPolicy'->'agentVisibility'->>'hiddenFromDefaultDirectory' = 'true')`,
      ));
    if (privateAgents.length === 0) return new Set<string>();
    const grants = await db
      .select({
        companyId: principalPermissionGrants.companyId,
        scope: principalPermissionGrants.scope,
      })
      .from(principalPermissionGrants)
      .where(and(
        inArray(principalPermissionGrants.companyId, [...new Set(privateAgents.map((agent) => agent.companyId))]),
        eq(principalPermissionGrants.principalType, "user"),
        eq(principalPermissionGrants.principalId, userId),
        inArray(principalPermissionGrants.permissionKey, ["tasks:assign", "tasks:assign_scope"]),
      ));
    const hidden = new Set<string>();
    for (const agent of privateAgents) {
      let named = false;
      for (const grant of grants) {
        if (grant.companyId !== agent.companyId || !grant.scope || Object.keys(grant.scope).length === 0) continue;
        if (await scopeAllows(db, agent.companyId, grant.scope, { assigneeAgentId: agent.id }, { requireStructuredScope: true })) {
          named = true;
          break;
        }
      }
      if (!named) hidden.add(agent.id);
    }
    return hidden;
  });
}

function boardVisibilityApplies(actor: AuthorizationActor): actor is AuthorizationActor & { userId: string } {
  return agentVisibilityEnforced()
    && actor.type === "board"
    && actor.source !== "local_implicit"
    && Boolean(actor.userId);
}

async function issueVisibleDespitePrivateAgent(db: DbLike, issueId: string, userId: string) {
  const rows = await db
    .select({ id: issues.id })
    .from(issues)
    .where(and(eq(issues.id, issueId), userParticipatesInIssueCondition(userId)))
    .limit(1);
  return rows.length > 0;
}

function userParticipatesInIssueCondition(userId: string): SQL<boolean> {
  return sql<boolean>`coalesce(${issues.createdByUserId} = ${userId} or ${issues.assigneeUserId} = ${userId}
    or ${issues.responsibleUserId} = ${userId} or ${issues.conversationUserId} = ${userId}
    or exists (select 1 from ${issueAccessGrants} july_grant where july_grant.issue_id = ${issues.id}
      and july_grant.subject_type = 'user' and july_grant.subject_id = ${userId} and july_grant.revoked_at is null), false)`;
}

/**
 * Called for board actors after upstream's instance-admin and local-board
 * allows. Null when the rule does not apply or has no objection.
 */
export async function decideBoardAgentVisibility(input: {
  db: DbLike;
  actor: AuthorizationActor;
  action: AuthorizationAction;
  resource: AuthorizationResource;
  scopeAllows: ScopeAllowsFn;
}): Promise<AuthorizationDecision | null> {
  const { db, actor, action, resource } = input;
  if (!boardVisibilityApplies(actor)) return null;
  const denyPrivate = () => denyDecision(action, "deny_agent_private", "Agent not found.");

  if (resource.type === "agent" && resource.agentId) {
    if (
      action !== "agent:read" && action !== "agent:wake" && action !== "agent_config:read" &&
      action !== "agent_config:update" && action !== "agent_instructions:update"
    ) return null;
    const hidden = await hiddenPrivateAgentIds(db, actor.userId, input.scopeAllows);
    return hidden.has(resource.agentId) ? denyPrivate() : null;
  }

  if (resource.type !== "issue") return null;
  if ((action === "tasks:assign" || action === "project:write_workspace") && resource.assigneeAgentId) {
    const hidden = await hiddenPrivateAgentIds(db, actor.userId, input.scopeAllows);
    if (hidden.has(resource.assigneeAgentId)) return denyPrivate();
  }
  if ((action === "issue:read" || action === "issue:comment" || action === "issue:mutate") && resource.issueId) {
    const hidden = await hiddenPrivateAgentIds(db, actor.userId, input.scopeAllows);
    if (hidden.size === 0) return null;
    const issue = await loadOwnScopeIssue(db, resource.issueId);
    if (!issue?.assigneeAgentId || !hidden.has(issue.assigneeAgentId)) return null;
    return await issueVisibleDespitePrivateAgent(db, issue.id, actor.userId)
      ? null
      : denyDecision(action, "deny_agent_private", "Task not found.");
  }
  return null;
}

/** The SQL form for board task lists; null when nothing is hidden. */
export async function boardAgentVisibilityIssueSqlCondition(
  db: DbLike,
  actor: AuthorizationActor,
  deps: { scopeAllows: ScopeAllowsFn; isInstanceAdmin: (userId: string) => Promise<boolean> },
): Promise<SQL<boolean> | null> {
  if (!boardVisibilityApplies(actor) || actor.isInstanceAdmin) return null;
  if (!actor.ignoreInstanceAdmin && actor.source !== "cloud_tenant" && await deps.isInstanceAdmin(actor.userId)) return null;
  const hidden = await hiddenPrivateAgentIds(db, actor.userId, deps.scopeAllows);
  if (hidden.size === 0) return null;
  const ids = [...hidden];
  return sql<boolean>`(${issues.assigneeAgentId} is null
    or ${issues.assigneeAgentId} not in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
    or ${userParticipatesInIssueCondition(actor.userId)})`;
}
