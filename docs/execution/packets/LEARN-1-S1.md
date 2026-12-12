# LEARN-1-S1 — each role gets a guide page built from the app the company runs, listing only what that role can do

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48889496391
Train-drop fix (TRAIN-6): merged origin/main; the guide's markup moved behind the seam (`renderRoleGuidePage` in `surface-runtime.ts`, the approvals-page way; `role-guide.ts` keeps the link and type), SURF001 clear; `learn-guide` moved from full shard 72 (610 s) to 64 (270+150=420 s); no assertion changed. Gates: typecheck, eslint, prettier, regen-shared, surface seam + UX grammar (54/54), test:contracts 52/52, test-reachability 20/20 green; test:unit 1550/1551 with the one red the uncommitted-tree guard (record-import-task 5/5 once committed); PostgreSQL learn-guide 1/1, 58 s local.
Tier **Critical** (reads permission data: grants, memberships, role versions; note §6). Base `origin/main` `aae9fe1a`; design
`packet/LEARN-1-DESIGN` `054e5c4a` (amendments 1-20 applied). No migration. Stops: none. Shard **64** (PostgreSQL file).

**For a shop owner:** open `/?guide` and pick a role. The page lists, in plain words, what that role can open, which records it
works with, and each thing it can do as numbered steps, with *What changed since the last release* first. It is rebuilt from the
release every time the app changes, so a customised button or field shows up. It is read-only and shows only what the role can do.

## Claims
1. `buildRoleGuide(release, predecessor, roleKey, locale)` is pure; same inputs give the same canonical bytes and digest, in one
   process and in another process under another time zone and locale (C11). Nothing is stored; cache key = (release root,
   predecessor root, role, locale, `GUIDE_RENDERER_VERSION`), never the viewer.
2. C1a: `staffRoleGrants` equals `north_star_internal.staff_role_catalog` for every role of the served release: grants, label and
   role version (the SQL `jsonb::text` hash, mirrored byte for byte). Tested against PostgreSQL.
3. C1b: for every role and every operation of the release the guide never lists a task the gateway's `operationRoleNarrowing`
   refuses that role; a Customize `narrowPermission` on Place order removes it from Admin's guide and says
   "You can no longer: Place order." under What changed.
4. Fields follow the record type's read grant (no per-field grant exists); classified fields carry "values may be hidden";
   required inputs stay in the steps by label (amendment 2).
5. Step ids `step:<subject id>/<open|input|press|approve|result>[/<qualifier>]`, ≤ 240, never carry the role (amendment 3).
   Shape frozen (review 3): `open` (list) → for a non-create, `open/<record screen id>` (form for an update, else record
   page) → `input/<input id>` (create) → `press` → `approve` → `result`. Every screen a step names is one the role may open
   (query permission held, review 1; tested with a role reading Legal entity through the bookkeeping report permission).
6. C2: a guide opens only for a holder of the role, a staff manager, or a person whose live grants already contain the role's
   application grants; otherwise 403 with no record type or task on the page. The viewer is the request's own principal:
   proven at the route (review 2) — the default demo person, re-membered to Mechanic/Driver only, gets 403 for Admin.
7. C1c: a held role version other than the live one always shows "pending an update"; an equal one never does (amendment 4).
8. Read-only: GET only, no form or button inside the guide, no write path.

## Decisions (one line each)
- Served where Customize is (local demo): the guide reads the Customize service's release loader (`guideInputs`); the signed-in
  pilot route is owed with the sign-in work, like the assistant (note §5).
- "What changed" = role capability difference ("You can now / no longer") + the release diff's changes to subjects the role can
  see, as fixed templates; `render.ts`'s whole-release sentences cannot be filtered per subject.
- Press-step words follow the shell's own rule (declared label, else the last word of the operation id, `surface-contract.ts`).
- "Where things are" lists the readable List and Task screens by module; the compiled navigation tree is S2's anchor source.
- Default demo person (review 2): provisioning withholds template publish/assign/disclose and purchase-order approve, but none
  is an active permission of the served release, so that person holds all of Admin's grants and may open Admin (asserted).
- `state` step kind (LEARN.md §2) is not in `GUIDE_STEP_KINDS`: lifecycle shows per record type; per-state buttons are filed.
- Not built, filed (review 4): buttons per lifecycle state (§2.3), workflows and documents (§2.5), declared field help (§1).
- `scripts/regen-shared.mjs` does not exist on main: the unit file is registered by hand in `package.json`, the reachability
  producers and the hygiene list.

## Slices
- S1 (this record): guide page + what changed. S2 (tours): `packet/LEARN-1-S2`, cut from this branch.

## Controls (`test/evidence/LEARN-1-S1.expected-red.json`, 7; all 7 reproduced red and restored at the fix commit)
`learn-guide-role-version-text-drifts` (C1a, PostgreSQL) · `learn-guide-ignores-role-narrowing` (C1b) ·
`learn-guide-skips-viewer-check` (C2) · `learn-guide-route-ignores-viewer` (C2 at the route, PostgreSQL) ·
`learn-guide-open-step-names-unreadable-screen` (claim 5) · `learn-guide-hides-pending-role-version` (C1c) ·
`learn-guide-bytes-not-reproducible` (C11).

## Gates
- Fix round at `028d41b0b` (Node 22.23.5; full history fetched): typecheck clean; eslint and prettier clean on the changed files;
  `test:unit` 1424/1424 (`learn-guide.test.ts` 9/9), `rental-customize-discovery` passed under the unchanged 90 s sandbox
  compile limit (walkthrough 171 s total); `test/postgres/learn-guide.test.ts` 1/1 (75 s, sandbox recipe); expected-red 7/7.
- `scripts/regen-shared.mjs` still absent: nothing new to register (no new test file).
- Full CI: not dispatched (instruction); rides a train. Critical read owed (permission data).

## Test it yourself
1. `node --import tsx --test test/unit/learn-guide.test.ts` (6 tests, about a minute).
2. `corepack pnpm dev`, then open `http://localhost:<port>/?guide`: two roles listed. Open **Mechanic/Driver**: one record type
   (Legal entity), "This role has no actions to take", one place (Companies). Open **Admin**: What changed first, then places,
   records and numbered steps. Reload: the digest in the footer is the same.
3. `/?guide=nobody` answers 403 "Guide unavailable" and shows no steps. On Admin, **Archive Legal entity** reads: Open
   Companies → Open the Legal entity you want to change → Press Archive → confirm → result.
4. The narrowing case, scripted: `node --import tsx --test --test-name-pattern=C1b test/unit/learn-guide.test.ts` compiles a
   Customize narrowing of Place order for `admin` and checks the task leaves Admin's guide with "You can no longer: Place order."

## Filed
- Signed-in (pilot) route for the guide; one capability projection shared with the business map (read D.8); review item 4's
  three unbuilt promises and the narrowing hole of C2's third rule: four rows in `current-plan-archive.md`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"LEARN-1-S1","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"028d41b0b9a5d5125d76bd0c697a502e9508a63a","changedPaths":["apps/api/src/composition-root.ts","apps/web/src/app-server.ts","apps/web/src/role-guide.ts","package.json","packages/customization/src/index.ts","packages/customization/src/learn-guide.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/learn-guide-audience.ts","test/architecture/repository-hygiene.test.ts","test/evidence/LEARN-1-S1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/learn-guide.test.ts","test/unit/learn-guide.test.ts"],"symbols":[{"path":"packages/customization/src/learn-guide.ts","name":"buildRoleGuide"},{"path":"packages/customization/src/learn-guide.ts","name":"staffRoleGrants"},{"path":"packages/customization/src/learn-guide.ts","name":"staffRoleVersion"},{"path":"packages/customization/src/learn-guide.ts","name":"guideVisibleTo"},{"path":"packages/customization/src/learn-guide.ts","name":"openRoleGuide"},{"path":"packages/customization/src/learn-guide.ts","name":"operationNarrowedFor"},{"path":"packages/postgres-provider/src/learn-guide-audience.ts","name":"readGuideAudience"},{"path":"apps/web/src/role-guide.ts","name":"renderRoleGuidePage"}]}
```
