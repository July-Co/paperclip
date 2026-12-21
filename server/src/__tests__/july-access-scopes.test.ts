// July fork: PAPERCLIP_AGENT_SCOPE=own and PAPERCLIP_AGENT_VISIBILITY=enforced.
// Each rule is checked with the variable set (the restriction) and unset
// (upstream's behaviour, unchanged).
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  agents,
  companies,
  companyMemberships,
  createDb,
  issues,
  principalPermissionGrants,
} from "@paperclipai/db";
import type { PermissionKey } from "@paperclipai/shared";
import {
  getEmbeddedPostgresTestSupport,
  startEmbeddedPostgresTestDatabase,
} from "./helpers/embedded-postgres.js";
import {
  authorizationService,
  issueReadSqlCondition,
  type AuthorizationActor,
  type AuthorizationResource,
} from "../services/authorization.js";
import { ensureHumanRoleDefaultGrants } from "../services/principal-access-compatibility.js";

const embeddedPostgresSupport = await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = embeddedPostgresSupport.supported ? describe : describe.skip;

type TestDb = ReturnType<typeof createDb>;

async function createCompany(db: TestDb) {
  return db.insert(companies).values({
    name: `July scopes ${randomUUID()}`,
    issuePrefix: `JS${randomUUID().slice(0, 6).toUpperCase()}`,
  }).returning().then((rows) => rows[0]!);
}

async function createAgent(db: TestDb, companyId: string, permissions: Record<string, unknown> = {}) {
  const agent = await db.insert(agents).values({
    companyId,
    name: `Agent ${randomUUID()}`,
    role: "engineer",
    permissions,
    adapterType: "process",
    adapterConfig: {},
    runtimeConfig: {},
  }).returning().then((rows) => rows[0]!);
  await db.insert(companyMemberships).values({
    companyId, principalType: "agent", principalId: agent.id, status: "active", membershipRole: "member",
  });
  return agent;
}

async function addUser(db: TestDb, companyId: string, role: "owner" | "admin" | "operator" | "viewer") {
  const userId = randomUUID();
  await db.insert(companyMemberships).values({
    companyId, principalType: "user", principalId: userId, status: "active", membershipRole: role,
  });
  await ensureHumanRoleDefaultGrants(db, { companyId, principalId: userId, membershipRole: role, grantedByUserId: null });
  return userId;
}

async function createIssue(db: TestDb, companyId: string, input: {
  parentId?: string | null;
  assigneeAgentId?: string | null;
  assigneeUserId?: string | null;
  createdByUserId?: string | null;
  conversationAgentId?: string | null;
  conversationUserId?: string | null;
} = {}) {
  return db.insert(issues).values({
    companyId,
    title: `Issue ${randomUUID()}`,
    status: "todo",
    priority: "medium",
    parentId: input.parentId ?? null,
    assigneeAgentId: input.assigneeAgentId ?? null,
    assigneeUserId: input.assigneeUserId ?? null,
    createdByUserId: input.createdByUserId ?? null,
    conversationAgentId: input.conversationAgentId ?? null,
    conversationUserId: input.conversationUserId ?? null,
    ...(input.conversationAgentId ? { conversationState: "waiting" } : {}),
    originKind: "manual",
  }).returning().then((rows) => rows[0]!);
}

function issueResource(issue: typeof issues.$inferSelect): AuthorizationResource {
  return {
    type: "issue",
    companyId: issue.companyId,
    issueId: issue.id,
    projectId: issue.projectId,
    parentIssueId: issue.parentId,
    assigneeAgentId: issue.assigneeAgentId,
    assigneeUserId: issue.assigneeUserId,
    status: issue.status,
  };
}

async function readableIds(db: TestDb, companyId: string, actor: AuthorizationActor) {
  const condition = await issueReadSqlCondition(db, actor);
  return (await db.select({ id: issues.id }).from(issues).where(and(eq(issues.companyId, companyId), condition)))
    .map((row) => row.id).sort();
}

const savedEnv = {
  scope: process.env.PAPERCLIP_AGENT_SCOPE,
  visibility: process.env.PAPERCLIP_AGENT_VISIBILITY,
};

function restoreEnv() {
  for (const [key, value] of [["PAPERCLIP_AGENT_SCOPE", savedEnv.scope], ["PAPERCLIP_AGENT_VISIBILITY", savedEnv.visibility]] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

describeEmbeddedPostgres("July fork access scopes", () => {
  let db!: TestDb;
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;

  beforeAll(async () => {
    tempDb = await startEmbeddedPostgresTestDatabase("paperclip-july-scopes-");
    db = createDb(tempDb.connectionString);
  }, 20_000);

  afterEach(restoreEnv);

  afterAll(async () => {
    restoreEnv();
    await db?.$client.end();
    await tempDb?.cleanup();
  });

  describe("PAPERCLIP_AGENT_SCOPE=own", () => {
    async function fixture() {
      const company = await createCompany(db);
      const me = await createAgent(db, company.id);
      const peer = await createAgent(db, company.id);
      const operator = await addUser(db, company.id, "operator");
      const parent = await createIssue(db, company.id, { assigneeAgentId: peer.id });
      const own = await createIssue(db, company.id, { parentId: parent.id, assigneeAgentId: me.id });
      const sibling = await createIssue(db, company.id, { parentId: parent.id, assigneeAgentId: peer.id });
      const ownChildForPeer = await createIssue(db, company.id, { parentId: own.id, assigneeAgentId: peer.id });
      const ownChildUnassigned = await createIssue(db, company.id, { parentId: own.id });
      const peerIdle = await createIssue(db, company.id, { assigneeAgentId: peer.id });
      const unassigned = await createIssue(db, company.id);
      const chat = await createIssue(db, company.id, {
        assigneeAgentId: me.id, conversationAgentId: me.id, conversationUserId: operator,
      });
      const actor: AuthorizationActor = { type: "agent", agentId: me.id, companyId: company.id, source: "agent_key" };
      return { company, me, peer, operator, parent, own, sibling, ownChildForPeer, ownChildUnassigned, peerIdle, unassigned, chat, actor };
    }

    it("leaves upstream's same-company agent access unchanged when unset", async () => {
      delete process.env.PAPERCLIP_AGENT_SCOPE;
      const f = await fixture();
      const authz = authorizationService(db);
      for (const action of ["issue:read", "issue:comment", "issue:mutate"] as const) {
        expect(await authz.decide({ actor: f.actor, action, resource: issueResource(f.peerIdle) }))
          .toMatchObject({ allowed: true });
      }
      expect(await authz.decide({ actor: f.actor, action: "agent:read", resource: { type: "agent", companyId: f.company.id, agentId: f.peer.id } }))
        .toMatchObject({ allowed: true, reason: "allow_company_agent" });
      expect(await authz.decide({ actor: f.actor, action: "company_scope:read", resource: { type: "company", companyId: f.company.id } }))
        .toMatchObject({ allowed: true });
      expect(await authz.decide({ actor: f.actor, action: "tasks:assign", resource: { type: "issue", companyId: f.company.id, assigneeAgentId: f.peer.id } }))
        .toMatchObject({ allowed: true });
      expect(await readableIds(db, f.company.id, f.actor)).toEqual(
        [f.parent, f.own, f.sibling, f.ownChildForPeer, f.ownChildUnassigned, f.peerIdle, f.unassigned, f.chat].map((issue) => issue.id).sort(),
      );
    });

    it("limits reads and lists to own tasks, their direct parent and sub-tasks, and own chats", async () => {
      process.env.PAPERCLIP_AGENT_SCOPE = "own";
      const f = await fixture();
      const authz = authorizationService(db);
      const read = async (issue: typeof issues.$inferSelect) =>
        (await authz.decide({ actor: f.actor, action: "issue:read", resource: issueResource(issue) })).allowed;
      expect(await read(f.own)).toBe(true);
      expect(await read(f.parent)).toBe(true);
      expect(await read(f.ownChildForPeer)).toBe(true);
      expect(await read(f.ownChildUnassigned)).toBe(true);
      expect(await read(f.chat)).toBe(true);
      expect(await read(f.sibling)).toBe(false);
      expect(await read(f.peerIdle)).toBe(false);
      expect(await read(f.unassigned)).toBe(false);
      expect(await authz.decide({ actor: f.actor, action: "issue:read", resource: issueResource(f.peerIdle) }))
        .toMatchObject({ allowed: false, reason: "deny_scope" });

      expect(await readableIds(db, f.company.id, f.actor)).toEqual(
        [f.parent, f.own, f.ownChildForPeer, f.ownChildUnassigned, f.chat].map((issue) => issue.id).sort(),
      );
      const batch = await authz.decideReads(f.actor, [f.own, f.peerIdle, f.parent, f.sibling].map(issueResource) as never);
      expect(batch.map((decision) => decision.allowed)).toEqual([true, false, true, false]);
    });

    it("lets the agent comment on what it may read but change only its own tasks", async () => {
      process.env.PAPERCLIP_AGENT_SCOPE = "own";
      const f = await fixture();
      const authz = authorizationService(db);
      const decide = async (action: "issue:comment" | "issue:mutate", issue: typeof issues.$inferSelect) =>
        (await authz.decide({ actor: f.actor, action, resource: issueResource(issue) })).allowed;
      expect(await decide("issue:comment", f.own)).toBe(true);
      expect(await decide("issue:mutate", f.own)).toBe(true);
      expect(await decide("issue:comment", f.parent)).toBe(true);
      expect(await decide("issue:mutate", f.parent)).toBe(false);
      expect(await decide("issue:comment", f.chat)).toBe(true);
      expect(await decide("issue:mutate", f.chat)).toBe(true);
      expect(await decide("issue:mutate", f.ownChildUnassigned)).toBe(true);
      // A sub-task handed to another agent is that agent's to change.
      expect(await decide("issue:mutate", f.ownChildForPeer)).toBe(false);
      // Another agent's idle task: neither comment nor change.
      expect(await decide("issue:comment", f.peerIdle)).toBe(false);
      expect(await decide("issue:mutate", f.peerIdle)).toBe(false);
      expect(await decide("issue:mutate", f.unassigned)).toBe(false);
    });

    it("allows sub-tasks under own tasks only, and only itself among agents", async () => {
      process.env.PAPERCLIP_AGENT_SCOPE = "own";
      const f = await fixture();
      const authz = authorizationService(db);
      const assign = async (resource: AuthorizationResource) =>
        authz.decide({ actor: f.actor, action: "tasks:assign", resource, scope: { assigneeAgentId: f.me.id } });
      expect(await assign({ type: "issue", companyId: f.company.id, parentIssueId: f.own.id, assigneeAgentId: f.me.id }))
        .toMatchObject({ allowed: true });
      expect(await assign({ type: "issue", companyId: f.company.id, parentIssueId: f.own.id, assigneeAgentId: f.peer.id }))
        .toMatchObject({ allowed: true });
      expect(await assign({ type: "issue", companyId: f.company.id, parentIssueId: f.peerIdle.id, assigneeAgentId: f.me.id }))
        .toMatchObject({ allowed: false, reason: "deny_scope" });
      expect(await assign({ type: "issue", companyId: f.company.id, assigneeAgentId: f.me.id }))
        .toMatchObject({ allowed: false, reason: "deny_scope" });
      // Idempotent re-use of a sub-task it created and handed on.
      expect(await assign({ ...issueResource(f.ownChildForPeer) })).toMatchObject({ allowed: true });
      expect(await assign({ ...issueResource(f.peerIdle) })).toMatchObject({ allowed: false });

      expect(await authz.decide({ actor: f.actor, action: "agent:read", resource: { type: "agent", companyId: f.company.id, agentId: f.me.id } }))
        .toMatchObject({ allowed: true });
      expect(await authz.decide({ actor: f.actor, action: "agent:read", resource: { type: "agent", companyId: f.company.id, agentId: f.peer.id } }))
        .toMatchObject({ allowed: false, reason: "deny_scope" });
      expect(await authz.decide({ actor: f.actor, action: "company_scope:read", resource: { type: "company", companyId: f.company.id } }))
        .toMatchObject({ allowed: false, reason: "deny_scope" });
    });

    it("applies to run JWTs and server-side agent actors, and never to board users", async () => {
      process.env.PAPERCLIP_AGENT_SCOPE = "own";
      const f = await fixture();
      const authz = authorizationService(db);
      const jwtActor: AuthorizationActor = { type: "agent", agentId: f.me.id, companyId: f.company.id, source: "agent_jwt", runId: randomUUID() };
      const machineryActor: AuthorizationActor = { type: "agent", agentId: f.me.id, companyId: f.company.id };
      for (const actor of [jwtActor, machineryActor]) {
        expect((await authz.decide({ actor, action: "issue:read", resource: issueResource(f.own) })).allowed).toBe(true);
        expect((await authz.decide({ actor, action: "issue:read", resource: issueResource(f.peerIdle) })).allowed).toBe(false);
      }
      const board: AuthorizationActor = { type: "board", userId: f.operator, source: "session" };
      expect((await authz.decide({ actor: board, action: "issue:read", resource: issueResource(f.peerIdle) })).allowed).toBe(true);
      expect((await authz.decide({ actor: board, action: "issue:mutate", resource: issueResource(f.peerIdle) })).allowed).toBe(true);
      expect((await readableIds(db, f.company.id, board)).length).toBe(8);
    });
  });

  describe("PAPERCLIP_AGENT_VISIBILITY=enforced", () => {
    async function fixture() {
      const company = await createCompany(db);
      const owner = await addUser(db, company.id, "owner");
      const operator = await addUser(db, company.id, "operator");
      const named = await addUser(db, company.id, "operator");
      const viewer = await addUser(db, company.id, "viewer");
      const privateAgent = await createAgent(db, company.id, {
        authorizationPolicy: { agentVisibility: { mode: "private" }, assignmentPolicy: { mode: "protected" } },
      });
      const publicAgent = await createAgent(db, company.id);
      // The provisioner's shape: a scoped assignment grant naming the agent.
      await db.insert(principalPermissionGrants).values({
        companyId: company.id, principalType: "user", principalId: named,
        permissionKey: "tasks:assign_scope" satisfies PermissionKey, scope: { assigneeAgentIds: [privateAgent.id] },
      });
      const ownersTask = await createIssue(db, company.id, { assigneeAgentId: privateAgent.id, createdByUserId: owner });
      const operatorsTask = await createIssue(db, company.id, { assigneeAgentId: privateAgent.id, createdByUserId: operator });
      const publicTask = await createIssue(db, company.id, { assigneeAgentId: publicAgent.id, createdByUserId: owner });
      const board = (userId: string): AuthorizationActor => ({ type: "board", userId, source: "session" });
      return { company, owner, operator, named, viewer, privateAgent, publicAgent, ownersTask, operatorsTask, publicTask, board };
    }

    it("leaves private agents listed and their tasks readable when unset (upstream)", async () => {
      delete process.env.PAPERCLIP_AGENT_VISIBILITY;
      const f = await fixture();
      const authz = authorizationService(db);
      expect(await authz.decide({ actor: f.board(f.operator), action: "agent:read", resource: { type: "agent", companyId: f.company.id, agentId: f.privateAgent.id } }))
        .toMatchObject({ allowed: true });
      expect((await authz.decide({ actor: f.board(f.operator), action: "issue:read", resource: issueResource(f.ownersTask) })).allowed).toBe(true);
      // The operator's role default (unscoped) tasks:assign grant already lets them assign to it upstream.
      expect((await authz.decide({ actor: f.board(f.operator), action: "tasks:assign",
        resource: { type: "issue", companyId: f.company.id, assigneeAgentId: f.privateAgent.id }, scope: { assigneeAgentId: f.privateAgent.id } })).allowed).toBe(true);
      expect(await readableIds(db, f.company.id, f.board(f.operator))).toEqual([f.ownersTask.id, f.operatorsTask.id, f.publicTask.id].sort());
    });

    it("hides a private agent and its tasks from members it is not for", async () => {
      process.env.PAPERCLIP_AGENT_VISIBILITY = "enforced";
      const f = await fixture();
      const authz = authorizationService(db);
      const agentRead = async (userId: string, agentId: string) =>
        authz.decide({ actor: f.board(userId), action: "agent:read", resource: { type: "agent", companyId: f.company.id, agentId } });
      expect(await agentRead(f.operator, f.privateAgent.id)).toMatchObject({ allowed: false, reason: "deny_agent_private" });
      expect(await agentRead(f.viewer, f.privateAgent.id)).toMatchObject({ allowed: false, reason: "deny_agent_private" });
      expect(await agentRead(f.named, f.privateAgent.id)).toMatchObject({ allowed: true });
      expect(await agentRead(f.owner, f.privateAgent.id)).toMatchObject({ allowed: true });
      expect(await agentRead(f.operator, f.publicAgent.id)).toMatchObject({ allowed: true });

      const issueRead = async (userId: string, issue: typeof issues.$inferSelect) =>
        (await authz.decide({ actor: f.board(userId), action: "issue:read", resource: issueResource(issue) })).allowed;
      expect(await issueRead(f.operator, f.ownersTask)).toBe(false);
      expect(await issueRead(f.operator, f.operatorsTask)).toBe(true);
      expect(await issueRead(f.operator, f.publicTask)).toBe(true);
      expect(await issueRead(f.named, f.ownersTask)).toBe(true);
      expect(await readableIds(db, f.company.id, f.board(f.operator))).toEqual([f.operatorsTask.id, f.publicTask.id].sort());
      expect(await readableIds(db, f.company.id, f.board(f.named))).toEqual([f.ownersTask.id, f.operatorsTask.id, f.publicTask.id].sort());
      expect((await authz.decide({ actor: f.board(f.operator), action: "issue:comment", resource: issueResource(f.ownersTask) })).allowed).toBe(false);
    });

    it("refuses assignment to a hidden private agent but not to a named user", async () => {
      process.env.PAPERCLIP_AGENT_VISIBILITY = "enforced";
      const f = await fixture();
      const authz = authorizationService(db);
      const assign = async (userId: string, agentId: string) => authz.decide({
        actor: f.board(userId), action: "tasks:assign",
        resource: { type: "issue", companyId: f.company.id, assigneeAgentId: agentId }, scope: { assigneeAgentId: agentId },
      });
      expect(await assign(f.operator, f.privateAgent.id)).toMatchObject({ allowed: false, reason: "deny_agent_private" });
      expect(await assign(f.named, f.privateAgent.id)).toMatchObject({ allowed: true });
      expect(await assign(f.owner, f.privateAgent.id)).toMatchObject({ allowed: true });
      expect(await assign(f.operator, f.publicAgent.id)).toMatchObject({ allowed: true });
    });

    it("does not change agent actors or the local trusted board", async () => {
      process.env.PAPERCLIP_AGENT_VISIBILITY = "enforced";
      const f = await fixture();
      const authz = authorizationService(db);
      expect((await authz.decide({ actor: { type: "board", source: "local_implicit" }, action: "agent:read",
        resource: { type: "agent", companyId: f.company.id, agentId: f.privateAgent.id } })).allowed).toBe(true);
      expect((await authz.decide({ actor: { type: "agent", agentId: f.publicAgent.id, companyId: f.company.id, source: "agent_key" },
        action: "agent:read", resource: { type: "agent", companyId: f.company.id, agentId: f.privateAgent.id } })).allowed).toBe(true);
    });
  });
});
