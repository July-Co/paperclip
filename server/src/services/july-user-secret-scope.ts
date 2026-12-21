/**
 * July fork: one personal secret per person, used in every company they are
 * an active member of. Opt-in with `PAPERCLIP_USER_SECRETS_SCOPE=instance`;
 * unset (or any other value) every export here is inert and user secrets are
 * per company exactly as upstream (see doc/JULY-FORK.md, "Personal secrets
 * across companies").
 *
 * Model: upstream stores a person's value as a `company_secrets` row
 * (scope "user", owner, definition) in one company. With the setting on, a
 * person has at most one value per definition key for the whole instance:
 * the row in whichever company it was first saved in (its "home"). Every
 * company that has an active definition with that key reads, shows, rotates
 * and removes that same row; nothing is copied, so a rotation is seen
 * everywhere on the next read.
 *
 * Safety rules (all enforced in `findInstanceUserSecretValues`):
 * - Only the owner's own rows are ever considered (`owner_user_id`).
 * - The company asking must have the definition (active, same key) and the
 *   person must be an active member of it; otherwise nothing is returned.
 * - Only values the instance can decrypt independently of any company are
 *   shared: provider `local_encrypted` (the instance master key), Paperclip
 *   managed, no company provider vault. A definition or value using a
 *   company's own vault (AWS etc.) keeps upstream's per-company behaviour.
 * - `PAPERCLIP_USER_SECRETS_INSTANCE_KEYS` (comma-separated definition keys)
 *   limits which keys are shared; unset means every key.
 */
import { and, desc, eq, isNull, ne } from "drizzle-orm";
import type { Db } from "@paperclipai/db";
import { companyMemberships, companySecrets, userSecretDefinitions } from "@paperclipai/db";

type DbLike = Pick<Db, "select">;
type DefinitionRow = typeof userSecretDefinitions.$inferSelect;
type SecretRow = typeof companySecrets.$inferSelect;

const SHARED_PROVIDER = "local_encrypted";
const SHARED_MANAGED_MODE = "paperclip_managed";

export function userSecretsInstanceScopeEnabled(): boolean {
  return process.env.PAPERCLIP_USER_SECRETS_SCOPE?.trim().toLowerCase() === "instance";
}

/** The allowlist from PAPERCLIP_USER_SECRETS_INSTANCE_KEYS, or null for "every key". */
export function userSecretsInstanceKeys(): Set<string> | null {
  const raw = process.env.PAPERCLIP_USER_SECRETS_INSTANCE_KEYS;
  if (raw === undefined || raw.trim() === "") return null;
  return new Set(raw.split(",").map((key) => key.trim()).filter(Boolean));
}

/**
 * True when a company's definition is shared instance-wide: setting on, key
 * allowed, and a definition whose values the instance key encrypts.
 */
export function isInstanceScopedUserSecretDefinition(
  definition: Pick<DefinitionRow, "key" | "provider" | "managedMode" | "providerConfigId">,
): boolean {
  if (!userSecretsInstanceScopeEnabled()) return false;
  const keys = userSecretsInstanceKeys();
  if (keys && !keys.has(definition.key)) return false;
  return (
    definition.provider === SHARED_PROVIDER &&
    definition.managedMode === SHARED_MANAGED_MODE &&
    definition.providerConfigId == null
  );
}

export async function isActiveCompanyMember(db: DbLike, companyId: string, userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: companyMemberships.id })
    .from(companyMemberships)
    .where(and(
      eq(companyMemberships.companyId, companyId),
      eq(companyMemberships.principalType, "user"),
      eq(companyMemberships.principalId, userId),
      eq(companyMemberships.status, "active"),
    ))
    .limit(1);
  return rows.length > 0;
}

export type InstanceUserSecretLookup =
  /** Not shared: use upstream's per-company lookup. */
  | { mode: "company" }
  /**
   * Shared. `values` are the owner's rows for this key, newest first;
   * `values[0]` is the one value in use. `member` is false when the owner is
   * not an active member of the asking company: then `values` is empty.
   */
  | { mode: "instance"; member: boolean; values: SecretRow[] };

/**
 * Every value the owner holds for `definition.key`, across all companies,
 * newest first (most recently updated wins, so a rotation keeps the value in
 * use and a legacy duplicate saved before the setting was turned on is
 * shadowed by whichever copy the person touched last).
 */
export async function findInstanceUserSecretValues(
  db: DbLike,
  input: { companyId: string; ownerUserId: string; definition: DefinitionRow },
): Promise<InstanceUserSecretLookup> {
  const { definition } = input;
  if (definition.companyId !== input.companyId || !isInstanceScopedUserSecretDefinition(definition)) {
    return { mode: "company" };
  }
  if (!(await isActiveCompanyMember(db, input.companyId, input.ownerUserId))) {
    return { mode: "instance", member: false, values: [] };
  }
  const rows = await db
    .select({ secret: companySecrets })
    .from(companySecrets)
    .innerJoin(userSecretDefinitions, and(
      eq(userSecretDefinitions.id, companySecrets.userSecretDefinitionId),
      eq(userSecretDefinitions.companyId, companySecrets.companyId),
    ))
    .where(and(
      eq(companySecrets.scope, "user"),
      eq(companySecrets.ownerUserId, input.ownerUserId),
      ne(companySecrets.status, "deleted"),
      eq(companySecrets.provider, SHARED_PROVIDER),
      eq(companySecrets.managedMode, SHARED_MANAGED_MODE),
      isNull(companySecrets.providerConfigId),
      eq(userSecretDefinitions.key, definition.key),
      ne(userSecretDefinitions.status, "deleted"),
      isNull(userSecretDefinitions.deletedAt),
    ))
    .orderBy(desc(companySecrets.updatedAt), desc(companySecrets.id));
  return { mode: "instance", member: true, values: rows.map((row) => row.secret) };
}
