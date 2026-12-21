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
| `server/src/ui-branding.ts` | Product branding from `PAPERCLIP_BRAND_*` and the nav mode from `PAPERCLIP_NAV_MODE` (additive; worktree branding unchanged) |
| `server/src/static-index-html.ts` | `readBrandedSiteManifest()` |
| `server/src/app.ts` | One helper and two `staticUi.get("/site.webmanifest", ...)` lines (static and vite-dev UI modes) |
| `server/src/__tests__/ui-branding.test.ts` | Tests for the above |
| `ui/src/lib/product-branding.ts` | `brandName()`, `brandLogoUrl()`, `hasCustomBrandName()`, `navMode()` accessors |
| `ui/src/lib/product-branding.test.tsx` | Tests for the accessors, title and lockup |
| `ui/src/context/BreadcrumbContext.tsx` | Document title suffix uses `brandName()` |
| `ui/src/components/PaperclipLockup.tsx` | Lockup renders the configured logo or name |
| `ui/src/pages/Auth.tsx` | Sign-in / sign-up heading uses `brandName()` |
| `ui/src/lib/simple-nav.ts` (new) | The simple navigation: primary and Admin lists, role rule, settings it leaves out, plugin page rows, the plugin approvals page rule |
| `ui/src/components/SimpleSidebar.tsx` (new) | Renders the simple navigation |
| `ui/src/lib/simple-nav.test.ts`, `ui/src/components/SimpleSidebar.test.tsx` (new) | Tests for the mode switch, role-gated Admin, plugin rows |
| `ui/src/components/Sidebar.tsx`, `Sidebar.production.tsx` | One `isSimpleNav()` dispatch each |
| `ui/src/components/MobileBottomNav.tsx` (+ test) | Simple-mode bottom bar (same items as the sidebar; a plugin approvals page takes the Approvals tab) |
| `ui/src/components/CompanySettingsSidebar.tsx`, `access/CompanySettingsNav.tsx` (+ test) | Settings nav skips `SIMPLE_NAV_HIDDEN_SETTINGS`; "Back to app" goes to the Inbox |
| `ui/src/components/SidebarAccountMenu.tsx`, `SidebarCompanyMenu.tsx` | Simple mode drops Settings, Invite, Documentation, feedback, Create organization |
| `ui/src/components/BoardDialogs.tsx`, `Layout.tsx` | Simple mode skips the GitHub star prompt and the announcement card |
| `ui/src/lib/company-home.ts` | Simple mode's home is the Inbox |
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

URLs must be `https://`/`http://`, root-relative (`/brand/logo.svg`) or
`data:image/...`; anything else is ignored.

Mechanism: the server already rewrites `index.html` on every request
(`applyUiBranding`, used for worktree previews). The fork extends it to write
`<meta name="paperclip-brand-*">` tags and a small `<style>` into the existing
`PAPERCLIP_RUNTIME_BRANDING` block, the favicon into the `PAPERCLIP_FAVICON`
block, and the name into the title. The UI reads the meta tags through
`ui/src/lib/product-branding.ts` (`brandName()`). Nothing is baked in at build
time, so one image serves any brand.

Not covered yet: the apple-touch and Android PWA icons (PNG files in
`ui/public/`), the animated loading paperclip, the `PaperclipMark` used by the
GitHub star prompt, and several hundred other literal "Paperclip" strings in
the UI (convert them to `brandName()` incrementally).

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
| Primary (everyone) | New Task button, then Inbox (`/decisions`, "what needs me", attention count), Tasks, Agents, Approvals (pending count; see below), then one row per routed plugin page (unless the plugin has its own `sidebar` slot), then plugin `sidebar` slots and launchers, then `sidebarPanel` slots |
| Admin (collapsed; owner/admin of the selected company, instance admin, or the local trusted board) | Dashboard, Costs, Activity, Routines, Artifacts, Members, Secrets, Plugins (System plugins), Settings. Rows whose page is in `PAPERCLIP_HIDDEN_SETTINGS` are left out |
| Settings sidebar / mobile settings tabs | Upstream's, minus Environments, Adapters, Experimental, Import, Export |
| Account menu | Profile, theme, sign out; no Settings, Invite, Documentation, Share feedback |
| Mobile bottom bar | Inbox, Tasks, New task, Agents, Approvals |
| Home (company root, switching company, "Back to app") | Inbox |

A plugin approvals page: when an installed plugin has a routed `page` slot
whose `displayName` is "Approvals" (`PLUGIN_APPROVALS_PAGE_NAME` in
`simple-nav.ts`; case and surrounding space ignored), that page is the one
Approvals destination: the primary list drops Paperclip's own Approvals row,
the plugin's row (its page row, or its own `sidebar` slot, which can carry a
count) stands in its place, Paperclip's `/approvals` page (agent hires, budget
overrides) becomes the first Admin row as "Paperclip approvals", and the
mobile bar's Approvals tab opens the plugin page. The manifest has no field
for "replaces a core page", so the label people see is the signal; no plugin
id is hard-coded. With no such plugin, nothing changes.

Not shown in simple mode: Search row (Cmd/Ctrl+K still works), Chat, Recents,
pinned rows and the "More" flyout, Projects, Skills, the `/apps` catalog,
Org, Timeline and Commentary (tabs of Activity), Goals, Cases, Status,
Decisions, Conference Room, Workspaces, Responsibilities, the sidebar agent
list, the GitHub star prompt and the announcement card. Not changed: the
command palette, page-level buttons (for example "New agent" on Agents), and
the legacy shell's account and organization menus (`*.production.tsx`, used
only when an instance turns the streamlined UI off and the user picks the
classic workspace).

Role check: `canSeeSimpleAdminNav()` reads `GET /api/cli-auth/me` (the board
access snapshot other client gates use) and hides Admin until it loads. It is
navigation only; the server authorizes every request as before.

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
