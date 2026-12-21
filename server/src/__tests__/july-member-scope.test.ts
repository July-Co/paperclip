// July fork: PAPERCLIP_MEMBER_SCOPE=strict. Operators and viewers get 403 on
// the company administration APIs; owners, admins, instance admins and the
// local board do not; unset, every request reaches the route as upstream.
import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { agents, companies, createDb, issues } from "@paperclipai/db";
import {
  getEmbeddedPostgresTestSupport,
  startEmbeddedPostgresTestDatabase,
} from "./helpers/embedded-postgres.js";
import { memberScopeGuard, redactDashboardSpendForMember } from "../middleware/july-member-scope.js";

const embeddedPostgresSupport = await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = embeddedPostgresSupport.supported ? describe : describe.skip;

type Role = "owner" | "admin" | "operator" | "viewer";

const saved = process.env.PAPERCLIP_MEMBER_SCOPE;

describeEmbeddedPostgres("PAPERCLIP_MEMBER_SCOPE=strict", () => {
  let db!: ReturnType<typeof createDb>;
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;
  let companyId = "";
  let otherCompanyId = "";
  let agentId = "";
  let issueIdentifier = "";

  beforeAll(async () => {
    tempDb = await startEmbeddedPostgresTestDatabase("paperclip-july-member-scope-");
    db = createDb(tempDb.connectionString);
    const prefix = `MS${randomUUID().slice(0, 4).toUpperCase()}`;
    const [company, other] = await db.insert(companies).values([
      { name: "Member scope", issuePrefix: prefix },
      { name: "Elsewhere", issuePrefix: `MO${randomUUID().slice(0, 4).toUpperCase()}` },
    ]).returning();
    companyId = company!.id;
    otherCompanyId = other!.id;
    const [agent] = await db.insert(agents).values({
      companyId, name: "Budgeted", role: "engineer", adapterType: "process", adapterConfig: {}, runtimeConfig: {},
    }).returning();
    agentId = agent!.id;
    issueIdentifier = `${prefix}-1`;
    await db.insert(issues).values({ companyId, title: "Spend", status: "todo", priority: "medium", identifier: issueIdentifier, issueNumber: 1 });
  }, 20_000);

  afterEach(() => {
    if (saved === undefined) delete process.env.PAPERCLIP_MEMBER_SCOPE;
    else process.env.PAPERCLIP_MEMBER_SCOPE = saved;
  });

  afterAll(async () => {
    await db?.$client.end();
    await tempDb?.cleanup();
  });

  function app(actor: Record<string, unknown>) {
    const server = express();
    server.use(express.json());
    server.use((req, _res, next) => {
      req.actor = actor as never;
      next();
    });
    server.use(memberScopeGuard(db));
    server.use((_req, res) => res.status(200).json({ reached: true }));
    return server;
  }

  const member = (role: Role, extra: Record<string, unknown> = {}) => app({
    type: "board", userId: randomUUID(), source: "session", isInstanceAdmin: false,
    companyIds: [companyId], memberships: [{ companyId, membershipRole: role, status: "active" }], ...extra,
  });

  const routes = (): Array<[string, string]> => [
    ["GET", `/companies/${companyId}/costs/summary`],
    ["GET", `/companies/${companyId}/costs/by-agent`],
    ["POST", `/companies/${companyId}/budgets/policies`],
    ["GET", `/companies/${companyId}/activity`],
    ["GET", `/companies/${companyId}/audit/agent-actions`],
    ["GET", `/companies/${companyId}/timeline`],
    ["GET", `/companies/${companyId}/invites`],
    ["POST", `/companies/${companyId}/invites`],
    ["GET", `/companies/${companyId}/members`],
    ["GET", `/companies/${companyId}/join-requests`],
    ["GET", `/companies/${companyId}/secrets`],
    ["POST", `/companies/${companyId}/secrets`],
    ["GET", `/companies/${companyId}/secrets/catalog`],
    ["GET", `/companies/${companyId}/user-secret-definitions`],
    ["PATCH", `/companies/${companyId}`],
    ["PATCH", `/companies/${companyId}/branding`],
    ["POST", `/companies/${companyId}/archive`],
    ["DELETE", `/companies/${companyId}`],
    ["GET", `/companies/${companyId}/routines`],
    ["POST", `/companies/${companyId}/routines`],
    ["GET", "/plugins"],
    ["GET", "/plugins/some.plugin"],
    ["GET", "/plugins/some.plugin/config"],
    ["GET", "/plugins/some.plugin/health"],
  ];

  const openRoutes = (): Array<[string, string]> => [
    ["GET", `/companies/${companyId}`],
    ["GET", `/companies/${companyId}/me/user-secrets`],
    ["POST", `/companies/${companyId}/me/user-secrets`],
    ["GET", `/companies/${companyId}/user-directory`],
    ["GET", `/companies/${companyId}/dashboard`],
    ["GET", `/companies/${companyId}/issues`],
    ["GET", `/companies/${companyId}/agents`],
    ["GET", "/plugins/ui-contributions"],
    ["POST", "/plugins/some.plugin/bridge/data"],
    ["GET", `/routines/${randomUUID()}`],
  ];

  async function status(server: express.Express, method: string, path: string) {
    const res = await (request(server) as unknown as Record<string, (path: string) => request.Test>)[method.toLowerCase()]!(path).send({});
    return res.status;
  }

  it("lets every request through when unset (upstream)", async () => {
    delete process.env.PAPERCLIP_MEMBER_SCOPE;
    for (const role of ["operator", "viewer"] as const) {
      for (const [method, path] of routes()) expect([role, method, path, await status(member(role), method, path)]).toEqual([role, method, path, 200]);
    }
  });

  it("refuses operators and viewers on administration routes", async () => {
    process.env.PAPERCLIP_MEMBER_SCOPE = "strict";
    for (const role of ["operator", "viewer"] as const) {
      for (const [method, path] of routes()) expect([role, method, path, await status(member(role), method, path)]).toEqual([role, method, path, 403]);
    }
    const res = await request(member("operator")).get(`/companies/${companyId}/costs/summary`);
    expect(res.body).toMatchObject({ code: "company_admin_required", details: { area: "costs" } });
  });

  it("keeps owners, admins, instance admins and the local board unaffected", async () => {
    process.env.PAPERCLIP_MEMBER_SCOPE = "strict";
    const servers = [
      member("owner"),
      member("admin"),
      member("operator", { isInstanceAdmin: true }),
      app({ type: "board", source: "local_implicit", isInstanceAdmin: true }),
    ];
    for (const server of servers) {
      for (const [method, path] of routes()) expect(await status(server, method, path)).toBe(200);
    }
  });

  it("leaves ordinary work, own secrets and agents alone", async () => {
    process.env.PAPERCLIP_MEMBER_SCOPE = "strict";
    for (const [method, path] of openRoutes()) expect([method, path, await status(member("operator"), method, path)]).toEqual([method, path, 200]);
    const agentApp = app({ type: "agent", agentId, companyId, source: "agent_key" });
    expect(await status(agentApp, "POST", `/companies/${companyId}/cost-events`)).toBe(200);
    expect(await status(agentApp, "GET", `/companies/${companyId}/secrets/catalog`)).toBe(200);
  });

  it("resolves the company of id-addressed routes", async () => {
    process.env.PAPERCLIP_MEMBER_SCOPE = "strict";
    expect(await status(member("operator"), "PATCH", `/agents/${agentId}/budgets`)).toBe(403);
    expect(await status(member("owner"), "PATCH", `/agents/${agentId}/budgets`)).toBe(200);
    expect(await status(member("operator"), "GET", `/issues/${issueIdentifier}/cost-summary`)).toBe(403);
    expect(await status(member("operator"), "GET", `/issues/${issueIdentifier.toLowerCase()}/cost-summary`)).toBe(403);
    // Unknown records and other companies fall through to the route's own 404/403.
    expect(await status(member("operator"), "PATCH", `/routines/${randomUUID()}`)).toBe(200);
    expect(await status(member("operator"), "GET", `/companies/${otherCompanyId}/costs/summary`)).toBe(200);
  });

  it("zeroes dashboard spend for operators and viewers only", () => {
    const summary = { companyId: "c", costs: { monthSpendCents: 1234, monthBudgetCents: 5000, monthUtilizationPercent: 24 }, pendingApprovals: 2 };
    const req = (role: Role) => ({ actor: { type: "board", userId: "u", source: "session", memberships: [{ companyId: "c", membershipRole: role, status: "active" }] } }) as never;
    delete process.env.PAPERCLIP_MEMBER_SCOPE;
    expect(redactDashboardSpendForMember(req("operator"), "c", summary)).toBe(summary);
    process.env.PAPERCLIP_MEMBER_SCOPE = "strict";
    expect(redactDashboardSpendForMember(req("owner"), "c", summary)).toBe(summary);
    expect(redactDashboardSpendForMember(req("viewer"), "c", summary)).toEqual({
      ...summary, costs: { monthSpendCents: 0, monthBudgetCents: 0, monthUtilizationPercent: 0 },
    });
  });
});
