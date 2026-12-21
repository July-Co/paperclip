# July fork of Paperclip

This repository (`July-Co/paperclip`) is a fork of
[`paperclipai/paperclip`](https://github.com/paperclipai/paperclip). This file
is the only fork-specific document; everything else is upstream's.

## Branch model

- `july/main` is the long-lived fork branch. It starts from an upstream
  **release tag**, never from upstream `master`, and carries a small stack of
  fork commits on top.
- The current base is **`v2026.1214.0`** (commit `39ab339c7`), the release our
  platform pins as `ghcr.io/paperclipai/paperclip:2026.1214.0`.
- `master` in the fork mirrors upstream `master` and carries no fork changes.
- Remotes: `origin` = `July-Co/paperclip`, `upstream` = `paperclipai/paperclip`.

### Files the fork touches

Keep this list current; it is what to look at when moving to a new tag.

| File | Change |
| --- | --- |
| `server/src/ui-branding.ts` | Product branding from `PAPERCLIP_BRAND_*` (incl. the company noun), the nav mode from `PAPERCLIP_NAV_MODE` and the member scope from `PAPERCLIP_MEMBER_SCOPE` as meta tags (additive; worktree branding unchanged) |
| `server/src/static-index-html.ts` | `readBrandedSiteManifest()` |
| `server/src/app.ts` | One helper and two `staticUi.get("/site.webmanifest", ...)` lines (static and vite-dev UI modes); `api.use(memberScopeGuard(db))` after `boardMutationGuard()`; `authDisableSignUp` passed to `healthRoutes` |
| `server/src/index.ts` | Passes `config.authDisableSignUp` to `createApp` |
| `server/src/routes/health.ts` | `authSignUpDisabled: true` in `/api/health` when sign-up is off |
| `server/src/services/july-access-scopes.ts` (new) | `PAPERCLIP_AGENT_SCOPE=own` and `PAPERCLIP_AGENT_VISIBILITY=enforced` rules (decision + SQL forms) |
| `server/src/services/authorization.ts` | Four hooks: `deny_agent_private` reason (+ its plain text), `scopeAllows` exported, `issueReadSqlCondition` wraps upstream's (renamed `upstreamIssueReadSqlCondition`) and ANDs the fork limits, one call each in `decideBase`'s board branch (after the instance-admin allow) and agent branch (after the task-bridge block) |
| `server/src/middleware/july-member-scope.ts` (new) | `PAPERCLIP_MEMBER_SCOPE=strict` route guard and dashboard spend redaction |
| `server/src/routes/agents.ts` | `assertAgentReadAllowed` answers 404 for `deny_agent_private` |
| `server/src/routes/issues.ts` | Agent chat open/read (`/companies/:id/chats/:agentRef`) answers 404 for a hidden private agent |
| `server/src/routes/dashboard.ts` | `redactDashboardSpendForMember` around the summary |
| `server/src/__tests__/july-access-scopes.test.ts`, `july-member-scope.test.ts` (new) | Server tests for the three access limits, on and off |
| `server/src/__tests__/ui-branding.test.ts` | Tests for the above |
| `ui/src/lib/product-branding.ts` | `brandName()`, `brandLogoUrl()`, `hasCustomBrandName()`, `navMode()`, `memberScope()`, `companyNoun()`, `companyNounPlural()`, `hasCustomCompanyNoun()`, `withIndefiniteArticle()` accessors |
| `ui/src/lib/product-branding.test.tsx` | Tests for the accessors, title, lockup, empty-state graphic and loading spinner |
| `ui/src/components/EmptyState.tsx`, `AnimatedPaperclipIcon.tsx` | No Paperclip mark under a brand: brand logo or nothing; neutral spinner |
| `ui/src/components/SidebarCompanyMenu.tsx`, `CompanySwitcher.tsx`, `ui/src/App.tsx` (start page), `ui/src/pages/CompanySettings.tsx` | Company noun |
| `ui/src/api/health.ts`, `ui/src/pages/Auth.tsx` (+ test) | No "Need an account? Create one" when the server reports sign-up off |
| `ui/src/components/CommandPalette.tsx` (+ `CommandPalette.simple.test.tsx`), `ui/src/hooks/useSimpleNavDestinations.ts` (new) | Simple mode palette offers only the simple navigation's destinations |
| About 25 files under `ui/src/{pages,components,lib}` reached from the simple navigation (task detail, task chat, Agents, agent detail, My secrets) | Literal "Paperclip" in user-visible copy replaced by `brandName()`; see "Branding" |
| `ui/src/context/BreadcrumbContext.tsx` | Document title suffix uses `brandName()` |
| `ui/src/components/PaperclipLockup.tsx` | Lockup renders the configured logo or name |
| `ui/src/pages/Auth.tsx` | Sign-in / sign-up heading uses `brandName()` |
| `ui/src/lib/simple-nav.ts` (new) | The simple navigation: primary and Admin lists, role rule, settings it leaves out, plugin page rows, the plugin approvals page rule |
| `ui/src/components/SimpleSidebar.tsx` (new) | Renders the simple navigation |
| `ui/src/lib/simple-nav.test.ts`, `ui/src/components/SimpleSidebar.test.tsx` (new) | Tests for the mode switch, role-gated Admin, plugin rows |
| `ui/src/components/Sidebar.tsx`, `Sidebar.production.tsx` | One `isSimpleNav()` dispatch each |
| `ui/src/components/MobileBottomNav.tsx` (+ test) | Simple-mode bottom bar (the sidebar's primary items except Chat; a plugin approvals page takes the Approvals tab) |
| `ui/src/components/CompanySettingsSidebar.tsx`, `access/CompanySettingsNav.tsx` (+ test) | Settings nav skips `SIMPLE_NAV_HIDDEN_SETTINGS`; "Back to app" goes to the Inbox; a limited member sees only Profile, plugin settings pages and "My secrets" |
| `ui/src/components/SidebarAccountMenu.tsx` (+ `SidebarAccountMenu.simple.test.tsx`), `SidebarCompanyMenu.tsx` | Simple mode drops Settings, Invite, Documentation, feedback, Create organization; the account menu adds "My secrets" |
| `ui/src/lib/member-scope.ts` (new, + test) | What the UI leaves out for an operator or viewer under `PAPERCLIP_MEMBER_SCOPE=strict` (see "What the UI leaves out") |
| `ui/src/pages/Secrets.tsx`, `ui/src/pages/secrets/MySecretsPage.tsx` (new), `Secrets.member-scope.test.tsx` (new) | `Secrets` picks the personal-only page for a limited member; upstream's page is renamed `CompanySecrets` and takes `?tab=my-secrets` as its first tab |
| `ui/src/components/AgentContextualSidebar.tsx` (+ `.member-scope.test.tsx`), `ui/src/pages/AgentDetail.tsx` (overview tiles), `ui/src/pages/Agents.tsx`, `ui/src/components/AgentsToolbar.tsx` (+ `.member-scope.test.tsx`) | Agent sections, overview tiles and "New Agent" a limited member is refused |
| `ui/src/pages/PluginPage.tsx` (+ `PluginPage.simple.test.tsx`) | Simple mode: a plugin page is titled by its page name, without the "System plugins" crumb or the Back-to-dashboard link |
| `ui/src/pages/Approvals.tsx` (+ `Approvals.simple.test.tsx`), `ApprovalDetail.tsx` | Breadcrumb takes the Admin row's name once a plugin approvals page took "Approvals" (`useCoreApprovalsPageLabel` in `useSimpleNavDestinations.ts`) |
| `ui/src/components/BoardDialogs.tsx`, `Layout.tsx` | Simple mode skips the GitHub star prompt and the announcement card |
| `ui/src/lib/company-home.ts` | Simple mode's home is the Inbox |
| `server/src/services/july-user-secret-scope.ts` (new) | `PAPERCLIP_USER_SECRETS_SCOPE=instance`: which definitions are shared, membership check, the one lookup of a person's value across companies |
| `server/src/services/secrets.ts` | User-secret hooks for the above: `getUserSecretValue` and `getUserSecretValueById` consult it (three small helpers next to them); `resolveUserSecretValue` decrypts in the value's home company and audits under the run's (`auditCompanyId`/`auditUserSecretDefinitionId` on `SecretResolutionOptions`, used by the two `recordAccessEvent` calls in `resolveSecretValueInternal`); `listCurrentUserSecretValues`, `getUserSecretDefinitionCoverage`, `createUserSecretValueInternal`, `rotateCurrentUserSecretValue`, `updateCurrentUserSecretValue`, `removeCurrentUserSecretValue` and the Claude OAuth confirmed rotation use the value's own company |
| `server/src/__tests__/july-user-secret-scope.test.ts` (new) | Tests for the above, on and off, including a run's adapter config resolution |
| `doc/JULY-FORK.md` | This file |

The fork must **not** change any Runner image input (see "Runner image"
below): `Dockerfile`, `.dockerignore`, `.npmrc`, root `package.json`,
`pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `patches/`,
`packages/paperclip-runner/`, `packages/paperclip-eval-kernel/`,
`packages/shared/src/{antigravity-models,provider-failure}.generated.ts`,
`scripts/{create-provider-pack-archive,link-plugin-dev-sdk,runner-image-identity,runner-image-layout}.mjs`.
Changing any of them changes the Runner inputs digest, and the build can then
no longer reuse upstream's published Runner image.

### Moving to a newer release tag

Preferred: **rebase** the fork stack onto the new tag. The history stays a
short, reviewable stack on top of an upstream release.

```sh
git fetch upstream --tags
NEW=v2026.MMDD.N                       # the release the platform will pin
git checkout july/main
git branch july/main-pre-$NEW          # keep the old stack for comparison
git rebase --onto "$NEW" v2026.1214.0 july/main   # replace v2026.1214.0 with the current base
# resolve conflicts (expected only in the files listed above), then:
git diff "$NEW" --stat                 # should list only the files above
```

Then update the base tag in this file and the Runner digest in the build
command below, re-run the verification (typecheck, tests, image build), and
force-push `july/main` with `--force-with-lease` (rebasing rewrites it).

Alternative: **merge** the tag (`git merge "$NEW"`) when `july/main` is shared
widely enough that rewriting it is a problem. Merges keep history but make
"what does the fork change?" harder to read; `git diff "$NEW" july/main`
still answers it.

Things to re-check on every move, because upstream changes them often:

- `ui/index.html`: `server/src/ui-branding.ts` replaces exact strings
  (`<title>Paperclip</title>`, the `apple-mobile-web-app-title` meta and the
  two startup-notice strings). If upstream reworded them, those replacements
  silently stop applying; the test in `ui-branding.test.ts` uses a copy of
  the template, so compare it with the real file.
- Upstream `master` has since added `server/src/open-graph.ts` (per-route
  Open Graph cards with hard-coded "Paperclip" titles, behind
  `PAPERCLIP_OPEN_GRAPH_START/END` markers). It is not in `v2026.1214.0`.
  When a release includes it, pass `brandName` into its titles/descriptions
  and drop the `og:site_name`/`og:title` tags this fork adds in
  `renderProductBrandingHead`.

## Branding

Set on the server container. All are optional; unset (or invalid) values
reproduce upstream exactly, byte for byte in the served HTML.

| Variable | Default | Effect |
| --- | --- | --- |
| `PAPERCLIP_BRAND_NAME` | `Paperclip` | Page `<title>` and in-app document title suffix, `apple-mobile-web-app-title`, the startup/"couldn't start" notice, sign-in and sign-up headings, the lockup on the sign-in page (rendered as text if no logo is set), `name`/`short_name` in `/site.webmanifest`, and `application-name`, `og:site_name`, `og:title` meta tags (emitted only when set) |
| `PAPERCLIP_BRAND_LOGO_URL` | unset (Paperclip SVG lockup) | Image shown in place of the Paperclip lockup |
| `PAPERCLIP_BRAND_FAVICON_URL` | unset (bundled `/favicon.*`) | Replaces the favicon links. A worktree preview (`PAPERCLIP_IN_WORKTREE=true`) keeps its generated favicon |
| `PAPERCLIP_BRAND_PRIMARY_COLOR` | unset (upstream monochrome tokens) | Hex colour (`#rgb` or `#rrggbb`) for `--primary` and `--sidebar-primary` in both themes; the matching `-foreground` is picked for contrast |
| `PAPERCLIP_BRAND_COMPANY_NOUN` | unset (each place keeps its word: "Organization", "organizations", "Company") | What the UI calls a company, e.g. `Department`. Written as `<meta name="paperclip-brand-company-noun">`; read by `companyNoun(fallback)`, which takes the fallback's case. Display text only: identifiers, routes and API fields keep "company" |
| `PAPERCLIP_BRAND_COMPANY_NOUN_PLURAL` | derived (`Department` -> `Departments`, `Agency` -> `Agencies`, `Branch` -> `Branches`) | Plural, when the derived one is wrong. Ignored without the singular |

URLs must be `https://`/`http://`, root-relative (`/brand/logo.svg`) or
`data:image/...`; anything else is ignored.

Mechanism: the server already rewrites `index.html` on every request
(`applyUiBranding`, used for worktree previews). The fork extends it to write
`<meta name="paperclip-brand-*">` tags and a small `<style>` into the existing
`PAPERCLIP_RUNTIME_BRANDING` block, the favicon into the `PAPERCLIP_FAVICON`
block, and the name into the title. The UI reads the meta tags through
`ui/src/lib/product-branding.ts` (`brandName()`). Nothing is baked in at build
time, so one image serves any brand.

With a brand name (or logo) set, empty states (`EmptyState`, e.g. the empty
Inbox) show the brand logo or nothing instead of the Paperclip artwork, and the
full-page loading state (`PaperclipLoading`) is a neutral spinner instead of
the animated paperclip.

Company noun, covered: the organization switcher (trigger label, "Select
…", list heading, "Couldn't load …", "No …", "Create …", "Manage …" in the
legacy switcher), the no-company start page (title, line, button; with a noun
set this English text replaces the translated one), and Settings → General
(breadcrumb fallback, "… name" field and hint, description hint and
placeholder, "No … selected", archive text and button). Not covered: Members
and invite pages, onboarding wizard, import/export, Cloud copy, and other
"organization"/"company" words elsewhere (about 60 places).

Sign-up: when sign-up is off (`PAPERCLIP_AUTH_DISABLE_SIGN_UP=true`, or
`auth.disableSignUp` in the config file) `/api/health` carries
`authSignUpDisabled: true` (anonymous callers included) and the sign-in page
leaves out "Need an account? Create one". With sign-up on the response and
page are upstream's.

Literal "Paperclip" in the UI: the user-visible copy on the pages the simple
navigation offers an ordinary member (task detail and its run ledger,
recovery, blocked/retry notices, interaction cards, task chat transcript
labels, chat delivery banner, Agents list, agent detail, My secrets) uses
`brandName()`. Kept on purpose: "Paperclip Labs" (who receives shared
feedback), "Paperclip GitHub App" (the real app's name), adapter names such as
"Paperclip Runner", strings matched against server-written text
(`successful-run-handoff.ts`, `system-notice-humanizer.ts`,
`task-chat/adjacent-errors.ts`), and the setup prompt sent to agents. A
heuristic count (`grep -w Paperclip` in non-test `ui/src` files, minus
comments, imports and the lucide `Paperclip` icon) went from 801 to 736 lines
(184 files). Text the server writes into tasks (system notices such as
"Paperclip tried to continue this task…") is not converted.

Not covered yet: the apple-touch and Android PWA icons (PNG files in
`ui/public/`), the `PaperclipMark` used by the GitHub star prompt, and the
remaining literal "Paperclip" strings in pages the simple navigation does not
offer (convert them to `brandName()` incrementally).

## Navigation mode

`PAPERCLIP_NAV_MODE=simple` on the server container replaces upstream's app
shell navigation with a short, fixed one. Unset (or any other value) keeps
upstream's navigation exactly; the served HTML is then byte for byte
upstream's. There is deliberately no per-user switch.

Delivery reuses the branding mechanism: `getProductBranding()` reads the
variable and `renderProductBrandingHead()` writes
`<meta name="paperclip-nav-mode" content="simple">`; the UI reads it with
`navMode()` in `ui/src/lib/product-branding.ts`. Everything simple mode shows
is defined in `ui/src/lib/simple-nav.ts`; the render sites only branch on
`isSimpleNav()`. Routes are untouched: "hidden" means not offered by the
navigation, and a direct URL still works (subject to the usual server checks).

| Simple-mode navigation | Contents |
| --- | --- |
| Header | Organization switcher (upstream's, unchanged text); no Create organization or Invite people |
| Primary (everyone) | New Task button, then Inbox (`/decisions`, "what needs me", attention count), Chat (`/chats`, unread count), Tasks, Agents, Approvals (pending count; see below), then one row per routed plugin page (unless the plugin has its own `sidebar` slot), then plugin `sidebar` slots and launchers, then `sidebarPanel` slots |
| Admin (collapsed; owner/admin of the selected company, instance admin, or the local trusted board) | Dashboard, Costs, Activity, Routines, Artifacts, Members, Secrets, Plugins (System plugins), Settings. Rows whose page is in `PAPERCLIP_HIDDEN_SETTINGS` are left out |
| Settings sidebar / mobile settings tabs | Upstream's, minus Environments, Adapters, Experimental, Import, Export |
| Account menu | Profile, My secrets (everyone; opens Secrets on its "My secrets" tab, `/company/settings/secrets?tab=my-secrets`; left out when `company.secrets` is in `PAPERCLIP_HIDDEN_SETTINGS`), theme, sign out; no Settings, Invite, Documentation, Share feedback |
| Mobile bottom bar | Inbox, Tasks, New task, Agents, Approvals (five slots; Chat is in the sidebar) |
| Command palette (Cmd/Ctrl+K) | Pages: exactly the rows above that this user sees (primary rows, plugin page rows, and the Admin rows for owners/admins); Actions: Create new task only; no Projects groups. Task and agent search results and "Search all" stay |
| Home (company root, switching company, "Back to app") | Inbox |

Plugin pages (`PluginPage`) in simple mode are titled by the page's own
name (e.g. "Approvals"), with no "System plugins" breadcrumb (an Admin page,
refused to members under strict) and no Back-to-dashboard link.

A plugin approvals page: when an installed plugin has a routed `page` slot
whose `displayName` is "Approvals" (`PLUGIN_APPROVALS_PAGE_NAME` in
`simple-nav.ts`; case and surrounding space ignored), that page is the one
Approvals destination: the primary list drops Paperclip's own Approvals row,
the plugin's row (its page row, or its own `sidebar` slot, which can carry a
count) stands in its place, Paperclip's `/approvals` page (agent hires, budget
overrides) becomes the first Admin row as "Paperclip approvals" ("System
approvals" when `PAPERCLIP_BRAND_NAME` is set; the page's breadcrumb and the
approval detail's parent crumb use the same name), and the mobile bar's
Approvals tab opens the plugin page. The manifest has no field
for "replaces a core page", so the label people see is the signal; no plugin
id is hard-coded. With no such plugin, nothing changes.

Not shown in simple mode: Search row (Cmd/Ctrl+K still works), Recents,
pinned rows and the "More" flyout, Projects, Skills, the `/apps` catalog,
Org, Timeline and Commentary (tabs of Activity), Goals, Cases, Status,
Decisions, Conference Room, Workspaces, Responsibilities, the sidebar agent
list, the GitHub star prompt and the announcement card. Not changed by the
navigation mode: page-level buttons (those a member is refused are left out
by `PAPERCLIP_MEMBER_SCOPE=strict` instead; see "What the UI leaves out"), and
the legacy shell's account and organization menus (`*.production.tsx`, used
only when an instance turns the streamlined UI off and the user picks the
classic workspace).

Role check: `canSeeSimpleAdminNav()` reads `GET /api/cli-auth/me` (the board
access snapshot other client gates use) and hides Admin until it loads. It is
navigation only; on its own the server authorizes every request as before. To
make the Admin pages actually refuse operators and viewers, also set
`PAPERCLIP_MEMBER_SCOPE=strict` (see "Access limits"); the two are separate on
purpose, so the navigation can change without changing authorization.

## Access limits

Three server settings that make access real rather than only hidden by the
navigation. Each is independent and opt-in; unset (or any other value),
authorization is upstream's. They only ever add a denial in front of
upstream's checks; nothing they allow skips an upstream check.

| Variable | Default | Effect |
| --- | --- | --- |
| `PAPERCLIP_AGENT_SCOPE` | unset (`standard`: upstream's same-company agent visibility) | `own`: an agent works only on its own tasks (below) |
| `PAPERCLIP_MEMBER_SCOPE` | unset (upstream's role checks) | `strict`: operators and viewers get 403 on the company's administration APIs |
| `PAPERCLIP_AGENT_VISIBILITY` | unset (private agents are listed and their tasks readable by every member) | `enforced`: a private agent is visible only to the people it is for |

Code: `server/src/services/july-access-scopes.ts` (agent scope, agent
visibility) and `server/src/middleware/july-member-scope.ts` (member scope);
tests in `server/src/__tests__/july-access-scopes.test.ts` and
`july-member-scope.test.ts` (each rule with the setting on, and off).

### `PAPERCLIP_AGENT_SCOPE=own`

Applies to every agent actor: agent API keys, run JWTs, and Paperclip's own
machinery deciding as an agent (workspace selection, stall wake-ups, chat
delivery). Task-bridge and skill-test keys keep their own narrower rules,
which run first. Board users are not affected.

"Own work" is a task assigned to the agent, or a chat whose agent it is
(`issues.conversation_agent_id`).

| Action | Allowed |
| --- | --- |
| Read, list, search, comment (`issue:read`, `issue:comment`) | Own work, its direct sub-tasks, and the direct parent of each own task. A sub-task is how an agent hands part of its work on and checks on it; the parent is where its task came from and where upstream's "direct parent report" comment goes |
| Change (`issue:mutate`: status, fields, checkout, documents) | Own work, and unassigned direct sub-tasks of own work (a sub-task it just created). Never a task assigned to another agent or a person, idle or not |
| Create / assign (`tasks:assign`, `project:write_workspace`) | A sub-task under own work (for itself or another agent); re-assigning a task it may change. Not a top-level task |
| Agents (`agent:read`, `agent:wake`) | Itself only. `GET /api/companies/:id/agents` returns just the agent; another agent's record is 403 |
| Company-wide views (`company_scope:read`) | None: company activity, costs, search, timeline, run telemetry, as for task-bridge keys and low-trust runs |
| Everything else (projects, secrets catalog, decision queues, its own configuration) | Upstream's rules |

A task it may not read answers 404 (upstream's "not visible" body); a change
to a task it may read but not change is upstream's `issue_write_not_visible`
403. Lists use the same rule as SQL (`issueReadSqlCondition`), so counts,
search and pagination agree with single reads.

Consequences: an agent @mentioned on another agent's task cannot read it
(upstream's mention grant is not honoured under `own`); a wake on such a task
finds it 404. Upstream flattens an agent's sub-task of a nested task under the
top parent; when that parent is someone else's, the create is refused, so an
agent creates sub-tasks under its own top-level tasks.

Hooks: `decideBase` agent branch (after the task-bridge block) calls
`decideAgentOwnScope`; `issueReadSqlCondition` ANDs
`agentOwnScopeIssueSqlCondition`.

### `PAPERCLIP_MEMBER_SCOPE=strict`

A middleware mounted on the API router right after `boardMutationGuard()`.
For a board user who is not an instance admin and not the local trusted
board, a request to a route below answers 403
`{ "error": "Company admin access required", "code": "company_admin_required", "details": { "area": ... } }`
unless their role in that company is owner or admin. Agents and requests for
companies the user is not a member of pass through to the route's own checks.

| Area | Routes |
| --- | --- |
| Costs and spend | `/companies/:id/{costs,budgets,budget-incidents,accounting,cost-events,finance-events}/**`, `/agents/:id/budgets`, `/issues/:ref/cost-summary`; the dashboard summary's `costs` figures are zeroed (`/companies/:id/dashboard` stays readable) |
| Activity and audit | `/companies/:id/{activity,audit,timeline}/**` (a task's own `/issues/:id/activity` stays open) |
| Members and invites | `/companies/:id/{members,invites,join-requests,openclaw/invite-prompt}/**`, `/invites/:id/revoke` (`/companies/:id/user-directory` stays open: assignee pickers use it) |
| Company secrets | `/companies/:id/{secrets,secret-providers,secret-provider-configs,secret-proposals,user-secret-definitions}/**`, `/secrets/:id/**`, `/secret-provider-configs/:id/**`. Not `/companies/:id/me/user-secrets` ("My secrets") |
| Company settings | `PATCH/PUT/POST/DELETE /companies/:id`, `/companies/:id/{branding,archive,export,exports,imports,prompt-injection-prevention}/**` (`GET /companies/:id` stays open) |
| Routines | `/companies/:id/routines/**`, `/routines/:id/**` except `GET /routines/:id` (a routine's task shows its origin), `/routine-triggers/:id/**` (not the public webhook) |
| Plugin management | `GET /plugins`, `/plugins/{examples,install}`, `/plugins/:id`, `/plugins/:id/{enable,disable,health,logs,upgrade,config,jobs}/**`, `/plugins/:id/companies/:cid/local-folders/**`; instance-wide, so allowed for an owner/admin of any company. Plugin UI contributions, tools, bridges, actions, data, streams, dashboards and webhooks stay open (plugin pages, e.g. the approvals plugin, work for everyone) |

Per-role matrix, company administration APIs (R = read, W = write, - = 403;
"upstream" is before, "strict" after; owners and admins are unchanged):

| Area | owner | admin | operator upstream -> strict | viewer upstream -> strict |
| --- | --- | --- | --- | --- |
| Costs, budgets, accounting | R W | R W | R W -> - | R -> - |
| Dashboard spend figures | shown | shown | shown -> zeroed | shown -> zeroed |
| Activity, timeline | R | R | R -> - | R -> - |
| Agent-action audit | `audit:view_agent_actions` grant (role default: operator only) | same | R -> - | - |
| Members list / change | `users:manage_permissions` (owner default) | - (no default grant) | - | - |
| Invites | `users:invite` (owner, admin, operator) | R W | R W -> - | - |
| Join requests | `joins:approve` (owner, admin) | R W | - | - |
| Company secrets | R W | R W | R W -> - | R -> - |
| User-secret definitions | R W | R W | - | - |
| My secrets (`/me/user-secrets`) | R W | R W | R W (unchanged) | R (unchanged) |
| Company settings, branding, archive, delete, import/export | W | W | W -> - | - |
| Routines | R W | R W | R W -> - | R -> - |
| Plugin list, config, health, logs, jobs | R | R | R -> - | R -> - |
| Plugin install, enable, disable, configure, upgrade, uninstall | instance admin only (upstream) | same | - | - |

Hooks: one `api.use(memberScopeGuard(db))` in `app.ts`, one
`redactDashboardSpendForMember` call in `routes/dashboard.ts`. It is separate
from `PAPERCLIP_NAV_MODE` so the navigation and authorization can change
independently; use both together.

#### What the UI leaves out

With the setting on, the server also writes
`<meta name="paperclip-member-scope" content="strict">` (read by
`memberScope()`), and the UI leaves out what the guard above would refuse a
"limited member": a user who is not owner/admin of the selected company, not
an instance admin and not the local trusted board (the Admin section's rule,
from the board access snapshot `GET /api/cli-auth/me`; no new endpoint).
Until the snapshot loads a member counts as limited. Display only; the server
decides. With the setting off nothing changes (`ui/src/lib/member-scope.ts`
answers "not limited" and the snapshot is not even fetched for it).

| Where | Left out for a limited member | Kept |
| --- | --- | --- |
| Secrets page (`/company/settings/secrets`) | Company secrets, Vaults and Proposals tabs, "New secret", the "…" menu (New folder, Import from a vault), "How secrets work"; the page is "My secrets" only (breadcrumb "My secrets"), so no "Company admin access required" banner and no company-secret requests | My secrets: add, replace, remove their own values |
| Settings sidebar and mobile settings tabs | General, Members, Connections (company-wide decision connection, prompt-injection settings, cost usage link), Environments, Access (instance admin), Export, Import, Experimental, System plugins (and the per-plugin list; no `GET /plugins`), Adapters | Profile, plugin settings pages, Secrets (labelled "My secrets") |
| Agent page sections | Activity (company activity and agent-action audit), Costs, Budgets | Overview, configuration sections (operators hold `agents:configure` by role default and the guard does not cover agent configuration), Runs |
| Agent overview tiles | Activity (its count came from a refused request and read 0), Costs, Budget used (links to refused pages) | Runs, Profile, Skills, Recent tasks |
| Viewer (no `agents:create` / `agents:configure` by role default) | Also "New Agent" on Agents (toolbar and empty state) and the agent configuration sections (Identity, Harness / Runtime, Secrets & variables, Permissions / Trust, Advanced) | Overview, Runs |

Checked and left as they are (an operator can use them under the settings
infiniagent runs): Inbox, Chat, Tasks and task detail (status, assignee,
composer, stop), Approvals (Paperclip's page: approve/reject need only board
access to the company), "New Agent" and agent configuration for operators,
agent pause/resume, the organization switcher (already without Create and
Invite in simple mode), the account menu, sign-in. Left although partly
refused: on an agent's "Secrets & variables" and "Harness / Runtime" sections
the company-secret pickers are empty for a limited member (the secrets
catalog is refused) while plain variables still save; the task composer's
routine mentions (a background `GET /routines` answers 403; no control). A
private agent under `PAPERCLIP_AGENT_VISIBILITY=enforced` is already absent
from lists and pickers (the server filters), and `PAPERCLIP_AGENT_SCOPE=own`
affects agents, not people, so neither needed UI changes. Not covered: the
upstream navigation's account-menu "Invite" and organization-menu "Invite
people" (an operator under strict gets 403 on invites; simple mode does not
show them), direct URLs to refused pages (they render the page's own error).

### `PAPERCLIP_AGENT_VISIBILITY=enforced`

An agent is private when `permissions.authorizationPolicy.agentVisibility.mode`
is `"private"` (or `agentVisibility.hiddenFromDefaultDirectory` is `true`):
the same fields upstream reads to restrict assignment
(`evaluateAuthorizationPolicyForAssignment`). It is visible to:

- owners and admins of its company, instance admins, the local trusted board;
- a user holding a `tasks:assign` or `tasks:assign_scope` grant in that
  company whose scope names the agent (`assigneeAgentIds`, `assigneeAgentId`,
  `agentIds`, `targetAgentIds`, `"agent:<id>"` in `allow`, or a manager
  subtree containing it; upstream's `scopeAllows` decides). An unscoped grant
  (the operator role default) names nobody and does not count.

Everyone else in the company: the agent is left out of agent lists
(`agent:read`), `GET /api/agents/:id` and the agent chat route answer 404,
assigning work to it is refused (403 `deny_agent_private`, also over a
role-default `tasks:assign` grant), and tasks assigned to it are hidden (404,
and left out of lists) unless the user created the task, is its assignee,
responsible user or chat user, or has an explicit task access grant. Agents
are not affected. A user's private-agent set is read once per request.

Provisioner API (as an instance admin or a company owner with
`users:manage_permissions`) for "agent X is for users A and B":

```sh
# 1. Make X private (and protected, so upstream's assignment rules also require a grant).
curl -X PATCH "$PAPERCLIP/api/agents/$X/permissions" -H 'content-type: application/json' -d '{
  "canCreateAgents": false, "canAssignTasks": false,
  "authorizationPolicy": { "agentVisibility": { "mode": "private" }, "assignmentPolicy": { "mode": "protected" } }
}'
# (or pass the same "permissions": { "authorizationPolicy": ... } when creating the agent)

# 2. For each of A and B: find the membership id, then set the member's grants.
curl "$PAPERCLIP/api/companies/$COMPANY/members"            # .members[] | select(.principalId == "<userId>") | .id, .grants
curl -X PATCH "$PAPERCLIP/api/companies/$COMPANY/members/$MEMBERSHIP_ID/permissions" -H 'content-type: application/json' -d '{
  "grants": [ ...the member's current grants..., { "permissionKey": "tasks:assign_scope", "scope": { "assigneeAgentIds": ["'$X'", "<other private agents for this user>"] } } ]
}'
```

`PATCH .../permissions` replaces the member's whole grant list, so send the
current grants (from `GET .../members`) plus the one scoped grant; a user has
at most one `tasks:assign_scope` grant per company, so list every private
agent they may use in it. Removing an agent from that list hides it again on
the next request. Requests need the `origin` header of the instance when made
with a session cookie (board mutation guard).

Hooks: `decideBase` board branch (after the instance-admin allow) calls
`decideBoardAgentVisibility`; `issueReadSqlCondition` ANDs
`boardAgentVisibilityIssueSqlCondition`; `assertAgentReadAllowed`
(`routes/agents.ts`) maps `deny_agent_private` to 404; the agent chat route in
`routes/issues.ts` checks `agent:read`.

### What infiniagent sets

On the Paperclip container: `PAPERCLIP_AGENT_SCOPE=own`,
`PAPERCLIP_MEMBER_SCOPE=strict`, `PAPERCLIP_AGENT_VISIBILITY=enforced` (with
`PAPERCLIP_NAV_MODE=simple`), and `PAPERCLIP_USER_SECRETS_SCOPE=instance` with
`PAPERCLIP_USER_SECRETS_INSTANCE_KEYS=CLAUDE_CODE_OAUTH_TOKEN` (see "Personal
secrets across companies"). The pods' tools `get_issue`, `add_comment` and
`update_issue` on their own assigned task, and chat replies (a comment on the
agent's own chat), keep working under `own`. The connector also defines
`list_agents` and `create_issue`; called with an agent's key under `own`,
`list_agents` returns only that agent and `create_issue` without a parent is
refused. The scheduler uses the board connection and is unaffected.

## Personal secrets across companies

Upstream keys a person's own secret ("My secrets", a `user_secret_ref`
binding such as `CLAUDE_CODE_OAUTH_TOKEN`) by company: the definition, the
value and the run-time lookup are all per company, so someone in three
departments pastes and rotates their token three times.

| Variable | Default | Effect |
| --- | --- | --- |
| `PAPERCLIP_USER_SECRETS_SCOPE` | unset (`company`: upstream, one value per company) | `instance`: one value per person and definition key, used in every company they are an active member of |
| `PAPERCLIP_USER_SECRETS_INSTANCE_KEYS` | unset (every key) | Comma-separated definition keys that are shared; other keys stay per company. Ignored without the scope setting |

Code: `server/src/services/july-user-secret-scope.ts` plus hooks in
`server/src/services/secrets.ts`; tests in
`server/src/__tests__/july-user-secret-scope.test.ts`. No schema change, no
UI change.

Design: one value, stored once. The value stays an ordinary upstream row
(`company_secrets`, scope `user`, owner, definition) in the company where the
person first saved it, its "home". Every company that has an active
definition with the same key reads, shows, replaces, disables and removes
that same row through one lookup (`findInstanceUserSecretValues`), so nothing
is copied and nothing goes stale: a rotation in any company is what every
company's next run gets, and "My secrets" in every company shows the same
set/not set, "Added"/"Replaced" time and version. Considered and rejected: a
fallback at resolution time (use another company's copy when this company
has none). It is smaller, but "My secrets" would say "not set" where runs
work, removal in one company would leave the other copies in use, and two
copies could hold different tokens.

Rules (with the setting on, for a shared key):

- Only the person's own rows are ever looked up (`owner_user_id`); another
  user's value is never returned, shown or writable (their secret id answers
  404 through `/me/user-secrets/:id`).
- The company asking must have an active definition with that key (the
  provisioner creates it per company). No definition, or a deleted one: no
  value there.
- The person must be an active member of the company asking (a
  `company_memberships` row with status `active`). Suspended, removed or
  never a member: no value there, "My secrets" shows not set, saving answers
  403. The home company's membership does not matter: leaving the department
  where it was first saved does not take it away elsewhere. (Upstream
  already fails a heartbeat run whose responsible user is not an active
  member: "The person this agent acts for is no longer an active member of
  this company." The fork's check also covers every other user-secret read.)
- Saving from a second company while a value exists answers 409 (as upstream
  does within one company); the UI offers Replace instead.
- Remove deletes the value and any older per-company copies of that key
  (saved before the setting was on), so no company falls back to one. Until
  then the most recently updated copy is the one in use everywhere.
- Audit: a read for a run is a `secret_access_events` row under the run's
  company and that company's definition (`secret_id` points at the home row).
  The `/me/user-secrets` activity entries are written under the company whose
  page was used.

Encryption and providers: provider configuration ("vaults") is per company
(`company_secret_provider_configs.company_id`, checked by
`assertSelectableProviderConfig`), while `local_encrypted` uses the one
instance master key (`PAPERCLIP_SECRETS_MASTER_KEY(_FILE)`) with no company
in the ciphertext. So only definitions and values that are `local_encrypted`,
Paperclip-managed and without a provider vault are shared; the value is
decrypted in its home company's context and needs nothing from the company
running it. A definition using a company vault (AWS Secrets Manager etc.) or
an external reference keeps upstream's per-company behaviour in that
company, and a shared value cannot be given a vault (422 on save or replace
with `providerConfigId`). The Claude Code OAuth definition is
`local_encrypted`.

Effects to know about: a company admin deleting the definition in the home
company deletes the value there (upstream cascade), which removes it for
every company; the person then saves it again from any company. The admin
coverage count (`/user-secret-definitions/:id/coverage`) counts each
member's shared value. Not covered: `secret-proposals.ts` (proposal source
lookup by declaration) still looks only in its own company. With the key
allowlist unset, every user-secret key is subject to the membership rule,
including per-connection credentials (`tool_app.*`, OAuth); those keys are
unique per company, so sharing gives them nothing, but a non-member (for
example an instance admin acting in a company they do not belong to) can no
longer save one. Set the allowlist to the keys you mean to share.

## Building the production image

The official image is built by `.github/workflows/docker.yml` with
`--target production` (the Dockerfile's last stage is `cloud`, so a plain
`docker build .` builds the hosted variant with extra plugins — always pass
`--target production`).

### Runner image (skip compiling the Runner)

The Dockerfile's `runner-artifacts` stages compile the Runner (Rust daemon,
Runner package, ~2.5 GB remote provider pack). Upstream publishes that tree as
`ghcr.io/paperclipai/paperclip-runner:inputs-<digest>`, where the digest
covers only the Runner's inputs and the Dockerfile text. Because the fork
changes none of those, it can reuse upstream's image for its base tag:

| | `v2026.1214.0` |
| --- | --- |
| Runner inputs digest | `4518db57beb4cbdd47a2054636ad332fd62fdda648e2a1076faa6bc3a787c2d2` |
| Runner image (multi-arch index, amd64 + arm64) | `ghcr.io/paperclipai/paperclip-runner@sha256:facd4ddff144ad577f821d8aa3179812f3897e84845fa0b88060a47c6dd86f69` |

How this was determined (re-do it for each new tag):

1. The official app image records it. Its config labels
   (`ghcr.io/paperclipai/paperclip:2026.1214.0`, both arches) carry
   `io.paperclip.runner.image` and `io.paperclip.runner.inputs-digest` with
   the values above, and `org.opencontainers.image.revision=39ab339c7…` (the
   tag commit). Anonymous registry read:
   ```sh
   T=$(curl -s "https://ghcr.io/token?scope=repository:paperclipai/paperclip:pull" | jq -r .token)
   curl -s -H "Authorization: Bearer $T" -H "Accept: application/vnd.oci.image.index.v1+json" \
     https://ghcr.io/v2/paperclipai/paperclip/manifests/2026.1214.0 | jq '.manifests[] | {platform, digest}'
   # then fetch one platform manifest, its .config.digest blob, and read .config.Labels
   ```
2. The registry tag `paperclipai/paperclip-runner:inputs-4518db57…` resolves
   to that index digest; its annotations name inputs digest `4518db57…`,
   variant `full`, source revision `fb5e98cfb` (an ancestor of the tag with
   no change to any Runner input).
3. Recomputing the identity from the tag's files with
   `scripts/runner-image-identity.mjs` gives the same `4518db57…`. The
   authoritative check for a given checkout is a (cheap) build of the
   identity stage:
   ```sh
   docker buildx build --target runner-artifacts-identity --output type=local,dest=/tmp/identity .
   jq -r .digest /tmp/identity/runner-image-identity.json
   ```
   and a quick "did we touch a Runner input" check:
   ```sh
   git diff --quiet v2026.1214.0 HEAD -- Dockerfile .dockerignore .npmrc package.json pnpm-lock.yaml \
     pnpm-workspace.yaml tsconfig.base.json patches packages/paperclip-runner packages/paperclip-eval-kernel \
     packages/shared/src/antigravity-models.generated.ts packages/shared/src/provider-failure.generated.ts \
     scripts/create-provider-pack-archive.mjs scripts/link-plugin-dev-sdk.mjs \
     scripts/runner-image-identity.mjs scripts/runner-image-layout.mjs && echo "runner inputs unchanged"
   ```

`PAPERCLIP_RUNNER_EXPECT_INPUTS_DIGEST` makes the build fail unless the
supplied Runner is a published image with exactly that inputs digest
(`scripts/check-runner-image-expectation.mjs`). Even without it,
`prepare-runner-vendor.mjs` refuses a Runner whose build stamp does not match
the tree. The Runner's recorded source revision does not need to equal the
app commit (the official image itself pairs `fb5e98cfb` with `39ab339c7`).

### Build command (published Runner; recommended)

```sh
RUNNER_IMAGE=ghcr.io/paperclipai/paperclip-runner@sha256:facd4ddff144ad577f821d8aa3179812f3897e84845fa0b88060a47c6dd86f69
RUNNER_INPUTS=4518db57beb4cbdd47a2054636ad332fd62fdda648e2a1076faa6bc3a787c2d2

docker buildx build \
  --target production \
  --platform linux/arm64 \
  --build-context runner-artifacts=docker-image://$RUNNER_IMAGE \
  --build-arg PAPERCLIP_RUNNER_EXPECT_INPUTS_DIGEST=$RUNNER_INPUTS \
  --build-arg PAPERCLIP_BUILD_COMMIT=$(git rev-parse HEAD) \
  --build-arg PAPERCLIP_BUILD_VERSION=$(git describe --tags --match 'v*' --long --dirty) \
  --build-arg CLI_TOOLS_CACHE_EPOCH=$(date -u +%G-W%V) \
  --label io.paperclip.runner.image=$RUNNER_IMAGE \
  --label io.paperclip.runner.inputs-digest=$RUNNER_INPUTS \
  --load -t paperclip-july:dev .
```

- `--platform`: `linux/arm64` on Apple Silicon, `linux/amd64` for x86 hosts.
  Build each arch natively; emulated cross-arch builds of the server step are
  very slow (upstream's workflow notes 38–45 minute stalls under QEMU).
- `PAPERCLIP_BUILD_COMMIT` must be a full 40-hex SHA; it is written to
  `server/dist/build-info.json`. With the published Runner, the remote
  provider pack comes from the Runner image regardless of this value.
- `PAPERCLIP_MACOS_RUNTIME_INPUTS_DIGEST` is left empty: the macOS remote
  runtime is built by upstream CI on a macOS runner and is absent from local
  builds (`docker/remote-runtimes/` holds only `.gitkeep`), so the image has
  no `darwin-arm64` SSH remote runtime. The official image has one.
- The CLI tools layer installs `@latest` agent CLIs, so it is not
  reproducible across weeks.
- Needs BuildKit/buildx (the Dockerfile uses `# syntax=docker/dockerfile:1.20`,
  `COPY --exclude`, `--build-context`). Give the Docker VM at least 8 GiB of
  memory and plan for tens of GB of disk/cache.
- Do not commit a refreshed `pnpm-lock.yaml`: it is a Runner input. A new
  UI/server dependency without a lockfile change is resolved privately by the
  `deps` stage.

### Build command (Runner from source)

Use this if the fork ever has to change a Runner input:

```sh
docker buildx build \
  --target production \
  --platform linux/arm64 \
  --build-arg PAPERCLIP_BUILD_COMMIT=$(git rev-parse HEAD) \
  --build-arg PAPERCLIP_BUILD_VERSION=$(git describe --tags --match 'v*' --long --dirty) \
  --build-arg CLI_TOOLS_CACHE_EPOCH=$(date -u +%G-W%V) \
  --load -t paperclip-july:dev .
```

This compiles the Rust daemon and builds the provider pack (only when
`PAPERCLIP_BUILD_COMMIT` is a full SHA; with it empty the image has no remote
provider pack and remote OpenCode/ACPX runs fail). Caveat: an inline pack has
no `runnerInputsDigest`, and a later server re-fetching a retained session's
pack falls back to `ghcr.io/paperclipai/paperclip:sha-<revision>`, which never
exists for a fork commit. Prefer the published Runner.

## GitHub Actions on the fork

Pushing `july/main` triggers nothing: every `push:` trigger is limited to
`master` (and `docker.yml` also to tags `v*`, `nightly/v*`, `beta/v*`).

- **`docker.yml`** (push to `master`, push of a `v*` tag, manual dispatch)
  runs on the fork and pushes to `ghcr.io/july-co/paperclip` with the fork's
  `GITHUB_TOKEN`: `:sha-<short>` on every build; `:<version>`,
  `:<major.minor>` and `:latest` on a `v*` tag; `:buildcache-amd64/arm64`.
  Its upstream-only jobs (`runner_image`, source/publication verification,
  canary reuse, merge-queue promotion, attestation) are skipped, so it
  builds the Runner inline every time. To make fork CI publish images of
  `july/main`, add a trigger for it and add the `--build-context` /
  `PAPERCLIP_RUNNER_EXPECT_INPUTS_DIGEST` inputs above (and skip the
  "Refresh lockfile" step). Caution: `git push origin --tags` would push
  every upstream `v*` tag and start one docker build per tag.
- **`runner-image.yml`**: publish and cache jobs are upstream-only; on the
  fork it can only build and check.
- **`release.yml`**: the canary path is upstream-gated; the nightly schedule
  is not repo-gated but publishes to npm via OIDC trusted publishing tied to
  upstream, so it is expected to fail at `npm publish` (inferred from the
  workflow, not tested). Disable it in the fork.
- **Upstream-gated, never run on the fork:** `cloud-migrator-artifacts.yml`,
  `cloud-readiness.yml`, `canary-finalize.yml`, `ci-profile.yml`,
  `ci-routing.yml`, `ci-runner-loss-rerun.yml`, `ci-test-durations.yml`,
  `chat-catalog-testops.yml`, `commitperclip-review.yml`,
  `docker-merge-group.yml`, `pr-merge-review.yml`,
  `pr-review-api-access.yml`, `release-verify.yml`,
  `runner-chaos-evals.yml`.
- **Not gated but need secrets the fork lacks (will fail):**
  `refresh-lockfile.yml` (push to master + daily cron;
  `LOCKFILE_BOT_PRIVATE_KEY`), `runner-full-stack-e2e.yml`,
  `runner-live-evals.yml`, `runner-protocol-live-evals.yml` (cron; LLM,
  Allure, Daytona keys), `crash-points.yml` and `e2e.yml` (dispatch only).
- **`agent-runtime-images.yml`** pushes to a hard-coded `ghcr.io/paperclipai`
  and would fail on permissions.
- **`pr.yml`** calls upstream's `paperclipai/paperclip/.github/workflows/pr-trusted.yml@master`,
  not the fork's copy.

Nothing in the fork can publish to npm or to upstream registries; its only
writes are to `ghcr.io/july-co/*`. Recommended: disable the scheduled
workflows (`release.yml`, `refresh-lockfile.yml`, the `runner-*-evals` and
`runner-full-stack-e2e.yml`) in the fork's Actions settings.
