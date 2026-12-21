import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  activityLog,
  companies,
  companyMemberships,
  companySecretBindings,
  companySecretVersions,
  companySecrets,
  createDb,
  secretAccessEvents,
  userSecretDeclarations,
  userSecretDefinitions,
} from "@paperclipai/db";
import { getEmbeddedPostgresTestSupport, startEmbeddedPostgresTestDatabase } from "./helpers/embedded-postgres.js";
import { secretService } from "../services/secrets.js";
import { resolveExecutionRunAdapterConfig } from "../services/heartbeat/run-preparation.js";

// July fork: PAPERCLIP_USER_SECRETS_SCOPE=instance (doc/JULY-FORK.md,
// "Personal secrets across companies").

const embeddedPostgresSupport = await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = embeddedPostgresSupport.supported ? describe : describe.skip;
if (!embeddedPostgresSupport.supported) {
  console.warn(`Skipping July user-secret scope tests: ${embeddedPostgresSupport.reason ?? "unsupported environment"}`);
}

const KEY = "CLAUDE_CODE_OAUTH_TOKEN";
const ENV_VARS = ["PAPERCLIP_USER_SECRETS_SCOPE", "PAPERCLIP_USER_SECRETS_INSTANCE_KEYS"] as const;

describeEmbeddedPostgres("July fork: personal secrets across companies", () => {
  let stopDb: (() => Promise<void>) | null = null;
  let db!: ReturnType<typeof createDb>;
  const previous = Object.fromEntries(ENV_VARS.map((key) => [key, process.env[key]]));
  const previousKeyFile = process.env.PAPERCLIP_SECRETS_MASTER_KEY_FILE;
  const secretsTmpDir = path.join(os.tmpdir(), `paperclip-july-user-secret-scope-${randomUUID()}`);

  beforeAll(async () => {
    mkdirSync(secretsTmpDir, { recursive: true });
    process.env.PAPERCLIP_SECRETS_MASTER_KEY_FILE = path.join(secretsTmpDir, "master.key");
    const started = await startEmbeddedPostgresTestDatabase("july-user-secret-scope");
    stopDb = started.cleanup;
    db = createDb(started.connectionString);
  });

  afterEach(async () => {
    for (const key of ENV_VARS) delete process.env[key];
    await db.delete(activityLog);
    await db.delete(secretAccessEvents);
    await db.delete(userSecretDeclarations);
    await db.delete(companySecretBindings);
    await db.delete(companySecretVersions);
    await db.delete(companySecrets);
    await db.delete(userSecretDefinitions);
    await db.delete(companyMemberships);
    await db.delete(companies);
  });

  afterAll(async () => {
    if (stopDb) await stopDb();
    for (const key of ENV_VARS) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
    if (previousKeyFile === undefined) delete process.env.PAPERCLIP_SECRETS_MASTER_KEY_FILE;
    else process.env.PAPERCLIP_SECRETS_MASTER_KEY_FILE = previousKeyFile;
    rmSync(secretsTmpDir, { recursive: true, force: true });
  });

  function instanceScope(keys?: string) {
    process.env.PAPERCLIP_USER_SECRETS_SCOPE = "instance";
    if (keys !== undefined) process.env.PAPERCLIP_USER_SECRETS_INSTANCE_KEYS = keys;
  }

  async function seedCompany(name: string) {
    const id = randomUUID();
    await db.insert(companies).values({
      id, name, issuePrefix: `T${id.slice(0, 7)}`.toUpperCase(), status: "active",
      createdAt: new Date(), updatedAt: new Date(),
    });
    return id;
  }

  async function member(companyId: string, userId: string, status = "active") {
    await db.insert(companyMemberships).values({
      companyId, principalType: "user", principalId: userId, status, membershipRole: "owner",
      createdAt: new Date(), updatedAt: new Date(),
    });
  }

  async function definition(companyId: string, key = KEY) {
    return secretService(db).createUserSecretDefinition(companyId, { key, name: "Claude Code OAuth token", provider: "local_encrypted" });
  }

  /** Two departments with the definition; user-1 in both, user-2 in the second only. */
  async function seedTwoDepartments() {
    const c1 = await seedCompany("Sales");
    const c2 = await seedCompany("Ops");
    await member(c1, "user-1");
    await member(c2, "user-1");
    await member(c2, "user-2");
    const d1 = await definition(c1);
    const d2 = await definition(c2);
    return { c1, c2, d1, d2 };
  }

  async function mySecret(companyId: string, userId: string, key = KEY) {
    const entries = await secretService(db).listCurrentUserSecretValues(companyId, userId);
    return entries.find((entry) => entry.definition.key === key)?.secret ?? null;
  }

  function resolveFor(companyId: string, userId: string, required = false) {
    return secretService(db).resolveUserSecretValue(
      companyId,
      { definitionKey: KEY, responsibleUserId: userId, required },
      { consumerType: "system", consumerId: "july-test", actorType: "system", responsibleUserId: userId },
    );
  }

  /** The run path: an agent whose adapter config binds the person's secret, resolved like a heartbeat run. */
  async function resolveRun(companyId: string, userId: string) {
    const agentId = randomUUID();
    const svc = secretService(db);
    await svc.syncUserSecretDeclarationsForTarget(companyId, { targetType: "agent", targetId: agentId }, [
      { definitionKey: KEY, configPath: `env.${KEY}`, envKey: KEY, required: false },
    ]);
    const resolved = await resolveExecutionRunAdapterConfig({
      companyId,
      agentId,
      adapterType: "process",
      responsibleUserId: userId,
      executionRunConfig: { env: { [KEY]: { type: "user_secret_ref", key: KEY, required: false } } },
      projectEnv: null,
      secretsSvc: svc,
    });
    return { agentId, env: (resolved.resolvedConfig.env ?? {}) as Record<string, string> };
  }

  it("off (unset): values stay per company, exactly as upstream", async () => {
    const { c1, c2, d2 } = await seedTwoDepartments();
    const svc = secretService(db);
    await svc.createCurrentUserSecretValue(c1, "user-1", { definitionKey: KEY, value: "fake-token-one" });

    expect(await mySecret(c1, "user-1")).not.toBeNull();
    expect(await mySecret(c2, "user-1")).toBeNull();
    expect(await resolveFor(c2, "user-1")).toBeNull();
    expect((await resolveRun(c2, "user-1")).env).toEqual({});
    await expect(resolveFor(c2, "user-1", true)).rejects.toMatchObject({ status: 422 });
    // A second, separate value in company 2 is allowed, as upstream.
    const second = await svc.createCurrentUserSecretValue(c2, "user-1", { definitionId: d2.id, value: "fake-token-two" });
    expect(second.companyId).toBe(c2);
    expect((await resolveRun(c2, "user-1")).env[KEY]).toBe("fake-token-two");
    expect((await resolveRun(c1, "user-1")).env[KEY]).toBe("fake-token-one");
    // Any other value of the variable is also upstream.
    process.env.PAPERCLIP_USER_SECRETS_SCOPE = "company";
    expect((await resolveRun(c2, "user-1")).env[KEY]).toBe("fake-token-two");
  });

  it("on: one value, set once, is shown and used in every company of the person, audited per company", async () => {
    instanceScope();
    const { c1, c2, d2 } = await seedTwoDepartments();
    const created = await secretService(db).createCurrentUserSecretValue(c1, "user-1", { definitionKey: KEY, value: "fake-token-one" });

    const inC2 = await mySecret(c2, "user-1");
    expect(inC2?.id).toBe(created.id);
    expect(inC2?.latestVersion).toBe(1);
    const run = await resolveRun(c2, "user-1");
    expect(run.env[KEY]).toBe("fake-token-one");
    expect((await resolveRun(c1, "user-1")).env[KEY]).toBe("fake-token-one");

    // Saving again from company 2 is a conflict (it is already set), not a copy.
    await expect(secretService(db).createCurrentUserSecretValue(c2, "user-1", { definitionKey: KEY, value: "x" }))
      .rejects.toMatchObject({ status: 409 });
    expect(await db.select().from(companySecrets).where(eq(companySecrets.scope, "user"))).toHaveLength(1);

    // The read for company 2's run is audited under company 2 and its definition.
    const events = await db.select().from(secretAccessEvents)
      .where(and(eq(secretAccessEvents.consumerType, "agent"), eq(secretAccessEvents.consumerId, run.agentId)));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      companyId: c2, secretId: created.id, userSecretDefinitionId: d2.id,
      responsibleUserId: "user-1", credentialOwnerUserId: "user-1", outcome: "success",
    });

    // The admin coverage view of company 2 counts it.
    expect(await secretService(db).getUserSecretDefinitionCoverage(c2, d2.id))
      .toMatchObject({ configuredCount: 1, missingCount: 1 });
  });

  it("on: never another user's value", async () => {
    instanceScope();
    const { c1, c2 } = await seedTwoDepartments();
    const svc = secretService(db);
    const created = await svc.createCurrentUserSecretValue(c1, "user-1", { definitionKey: KEY, value: "fake-token-one" });

    expect(await mySecret(c2, "user-2")).toBeNull();
    expect(await resolveFor(c2, "user-2")).toBeNull();
    expect((await resolveRun(c2, "user-2")).env).toEqual({});
    await expect(svc.rotateCurrentUserSecretValue(c2, "user-2", created.id, { value: "stolen" }))
      .rejects.toMatchObject({ status: 404 });
    await expect(svc.removeCurrentUserSecretValue(c2, "user-2", created.id)).rejects.toMatchObject({ status: 404 });
    await expect(svc.updateCurrentUserSecretValue(c2, "user-2", created.id, { status: "disabled" }))
      .rejects.toMatchObject({ status: 404 });

    // user-2's own value is theirs alone.
    await svc.createCurrentUserSecretValue(c2, "user-2", { definitionKey: KEY, value: "fake-token-user-two" });
    expect((await resolveRun(c2, "user-2")).env[KEY]).toBe("fake-token-user-two");
    expect((await resolveRun(c2, "user-1")).env[KEY]).toBe("fake-token-one");
    expect((await resolveRun(c1, "user-2")).env).toEqual({});
  });

  it("on: a person who is not an active member of the run's company gets nothing there", async () => {
    instanceScope();
    const c1 = await seedCompany("Sales");
    const c2 = await seedCompany("Ops");
    const c3 = await seedCompany("Legal");
    await member(c1, "user-1");
    await member(c2, "user-1", "suspended");
    await Promise.all([definition(c1), definition(c2), definition(c3)]);
    const svc = secretService(db);
    const created = await svc.createCurrentUserSecretValue(c1, "user-1", { definitionKey: KEY, value: "fake-token-one" });

    for (const companyId of [c2, c3]) {
      expect(await mySecret(companyId, "user-1")).toBeNull();
      expect(await resolveFor(companyId, "user-1")).toBeNull();
      expect((await resolveRun(companyId, "user-1")).env).toEqual({});
      await expect(svc.rotateCurrentUserSecretValue(companyId, "user-1", created.id, { value: "x" }))
        .rejects.toMatchObject({ status: 404 });
      await expect(svc.createCurrentUserSecretValue(companyId, "user-1", { definitionKey: KEY, value: "x" }))
        .rejects.toMatchObject({ status: 403 });
    }
    expect((await resolveRun(c1, "user-1")).env[KEY]).toBe("fake-token-one");
  });

  it("on: a company without the definition does not get the value", async () => {
    instanceScope();
    const c1 = await seedCompany("Sales");
    const c2 = await seedCompany("Ops");
    await member(c1, "user-1");
    await member(c2, "user-1");
    await definition(c1);
    await definition(c2, "SOMETHING_ELSE");
    await secretService(db).createCurrentUserSecretValue(c1, "user-1", { definitionKey: KEY, value: "fake-token-one" });

    expect(await resolveFor(c2, "user-1")).toBeNull();
    await expect(resolveFor(c2, "user-1", true)).rejects.toMatchObject({ status: 404 });
    expect(await mySecret(c2, "user-1", "SOMETHING_ELSE")).toBeNull();

    // A deleted definition counts as missing too.
    const d2 = await definition(c2);
    expect((await resolveRun(c2, "user-1")).env[KEY]).toBe("fake-token-one");
    await secretService(db).removeUserSecretDefinition(c2, d2.id);
    expect(await resolveFor(c2, "user-1")).toBeNull();
    expect((await resolveRun(c1, "user-1")).env[KEY]).toBe("fake-token-one");
  });

  it("on: rotate in one company and remove in another apply everywhere", async () => {
    instanceScope();
    const { c1, c2 } = await seedTwoDepartments();
    const svc = secretService(db);
    const created = await svc.createCurrentUserSecretValue(c1, "user-1", { definitionKey: KEY, value: "fake-token-one" });

    const shown = await mySecret(c2, "user-1");
    const rotated = await svc.rotateCurrentUserSecretValue(c2, "user-1", shown!.id, { value: "fake-token-rotated" });
    expect(rotated.id).toBe(created.id);
    const inC1 = await mySecret(c1, "user-1");
    expect(inC1?.latestVersion).toBe(2);
    expect(inC1?.lastRotatedAt?.getTime()).toBe(rotated.lastRotatedAt?.getTime());
    expect((await resolveRun(c1, "user-1")).env[KEY]).toBe("fake-token-rotated");
    expect((await resolveRun(c2, "user-1")).env[KEY]).toBe("fake-token-rotated");

    // Disabling from company 2 disables it for company 1's runs as well.
    await svc.updateCurrentUserSecretValue(c2, "user-1", created.id, { status: "disabled" });
    await expect(resolveFor(c1, "user-1", true)).rejects.toMatchObject({ status: 422 });
    await svc.updateCurrentUserSecretValue(c1, "user-1", created.id, { status: "active" });

    // A provider vault cannot be attached to a shared value.
    await expect(svc.rotateCurrentUserSecretValue(c2, "user-1", created.id, { value: "v", providerConfigId: randomUUID() }))
      .rejects.toMatchObject({ status: 422 });

    await svc.removeCurrentUserSecretValue(c2, "user-1", created.id);
    expect(await mySecret(c1, "user-1")).toBeNull();
    expect(await mySecret(c2, "user-1")).toBeNull();
    expect((await resolveRun(c1, "user-1")).env).toEqual({});
  });

  it("on: duplicates saved before the setting are shadowed by the newest and all removed together", async () => {
    const { c1, c2 } = await seedTwoDepartments();
    const svc = secretService(db);
    await svc.createCurrentUserSecretValue(c1, "user-1", { definitionKey: KEY, value: "fake-old" });
    const newer = await svc.createCurrentUserSecretValue(c2, "user-1", { definitionKey: KEY, value: "fake-new" });

    instanceScope();
    expect((await mySecret(c1, "user-1"))?.id).toBe(newer.id);
    expect((await resolveRun(c1, "user-1")).env[KEY]).toBe("fake-new");

    await svc.removeCurrentUserSecretValue(c1, "user-1", newer.id);
    expect(await mySecret(c1, "user-1")).toBeNull();
    expect(await mySecret(c2, "user-1")).toBeNull();
    const left = await db.select().from(companySecrets).where(eq(companySecrets.scope, "user"));
    expect(left).toHaveLength(0);
  });

  it("on: PAPERCLIP_USER_SECRETS_INSTANCE_KEYS limits which keys are shared", async () => {
    instanceScope("OTHER_KEY, ANOTHER");
    const { c1, c2 } = await seedTwoDepartments();
    await secretService(db).createCurrentUserSecretValue(c1, "user-1", { definitionKey: KEY, value: "fake-token-one" });
    expect(await mySecret(c2, "user-1")).toBeNull();
    expect((await resolveRun(c2, "user-1")).env).toEqual({});

    process.env.PAPERCLIP_USER_SECRETS_INSTANCE_KEYS = `OTHER_KEY,${KEY}`;
    expect((await resolveRun(c2, "user-1")).env[KEY]).toBe("fake-token-one");
  });

  it("on: a definition backed by a company vault keeps the per-company behaviour", async () => {
    instanceScope();
    const { c1, c2, d2 } = await seedTwoDepartments();
    await secretService(db).createCurrentUserSecretValue(c1, "user-1", { definitionKey: KEY, value: "fake-token-one" });
    // Company 2 switches its definition to an external provider: not shared there.
    await db.update(userSecretDefinitions).set({ provider: "aws_secrets_manager" }).where(eq(userSecretDefinitions.id, d2.id));
    expect(await mySecret(c2, "user-1")).toBeNull();
    expect(await resolveFor(c2, "user-1")).toBeNull();
  });
});
