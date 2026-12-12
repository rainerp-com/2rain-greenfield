# LEARN-1-S2 — "Show me": guided tours over the real screens, built from the role guide

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48889496391
Train-drop fix (TRAIN-6): merged origin/main, then S1's fix (`2aab2989`); `renderGuideTourBanner` moved behind the seam into `surface-runtime.ts` (SURF001 clear); the app-server call is back to the pinned `renderSurfaceRuntime(view, url.href)` (UX004, pin and rule unchanged); the contract declares the progression button's `data-action-id`. Gates: typecheck, eslint, prettier, regen-shared, seam + UX grammar + reachability 74/74, test:contracts 52/52, test:unit 1559/1559; PostgreSQL learn-guide 1/1 (55 s local, shard 64), page-budget 1/1 (50 s).
Tier Standard (renderer attributes and a read-only route; note §6). Branch `packet/LEARN-1-S2` cut from `packet/LEARN-1-S1`
(instruction; AGENTS §3's "never stacked" is overridden by the owner's slice order, and S1 integrates first); the S1 fix
round is merged in (`origin/packet/LEARN-1-S1` @ `51ed02763`, no rebase). No migration. Stops: none. PostgreSQL: shard 64
(S1's file) and `postgres-commercial` (page budget).

**For a shop owner:** every task on a role's guide page has **Show me**. It opens the screen the first step names and puts a
banner on top: "step 1 of 5 — Open Companies.", with the real link outlined. **Next step**, **Back** and **End tour** move it.
For a change to an existing record the tour waits while you open one, then outlines that record's button. Leave and come back
later: the tour is still there on every screen until you end it. It only points; it never presses anything.

## Claims
1. Tours are built from the same guide document as S1: each step's anchor (`surfaceId`, `fieldId`, `operationId`) comes from the
   guide JSON; no selector is made up (note §6).
2. Anchors (review 5, claim narrowed): `data-action-id` on six renderer sites only — capability command, lifecycle form, record
   form Save, composition action (its action id), linked-step door, popup-action revision; `data-nav-id` on navigation links,
   `data-surface-id` on the page grid. Every other `<button>` in the ten shell renderers (75) is listed in the conformance
   test's inventory by its opening tag; a new or lost anchor fails it. Owed an anchor (data-changing, unanchored): task-stage
   Confirm / Request approval / Fill / default stage, document editor `draftAction` save / save-then / confirm / add / remove,
   board move and Review move, Clock out, Generate PDF and Attach, `draftCreate`, approval decisions (approve / decline,
   APPROVED / DECLINED), run retry / cancel, `templateAction`, `lineFill`, card recover / queue.
3. Reach (review 6): a create's tour reaches Save; a non-create's tour opens the list, waits on the record the person opens
   (`step:<op>/open/<record screen>`, S1), then outlines that page's button — walked over HTTP for Archive Legal entity, and
   Update's Save carries its anchor. Not reached: the 52 of Admin's 174 tasks a composition action runs (pinned by a test).
4. A tour grants no access (review 7): it only redirects to `/?surface=<id>` and the screen route decides. A staff manager
   holding only Mechanic/Driver tours Admin's Place order: the list answers 422, no rows, and no banner (banner: 200 pages only).
5. Cost (review 8): a toured page reuses its own request view and the tour route's C2 decision (kept in process by tenant,
   environment, principal, release, role, task); the purchase order detail with a tour on measures 2 transactions, 35
   statements, 3 policy reads, 0 repeats — inside its SPEED-1 ceilings (2/38/3/0), now asserted by the page-budget test.
6. Resumable and skippable: one `HttpOnly; SameSite=Lax` cookie `northstar-guide-tour=<role>|<task>|<step>`; End tour clears it.
7. Never changes data: GET-only route answering a redirect; the banner holds links, no form or button; the one script (sha256
   under the existing CSP, no `unsafe-inline`) only outlines and scrolls.
8. The tour route decides through S1's `openRoleGuide` (C2): 403 for a role the person may not read, 404 for an unknown task or
   step, neither sets the cookie. A return link must be a same-origin `/?` path.

## Decisions (one line each)
- State in a cookie rather than the link alone, so a tour survives clicking through the real app; LEARN.md §6 still says "the
  link" — the note lives on `packet/LEARN-1-DESIGN`, not on this branch; its amendment is owed there (filed).
- The remembered C2 decision lasts until the tour moves or ends or the process restarts: a person whose access is revoked
  mid-tour keeps the banner (labels only, never records) until then; every move re-decides.
- The checked-in lineage is parsed once per Customize service, so the guide's definition cache hits (review 8).
- "Show me in Practice" waits for S3 (note §6); S2 tours run on the screens the person is on.

## Controls (`test/evidence/LEARN-1-S2.expected-red.json`, 7)
`learn-tour-script-clicks` · `learn-tour-open-redirect` · `learn-tour-end-keeps-cookie` · `learn-tour-command-button-unanchored`
(review 5) · `learn-tour-sends-to-record-without-one` (review 6) · `learn-tour-banner-on-refused-screen` (review 7, PostgreSQL) ·
`learn-tour-page-rereads-policy` (review 8, page budget).
All seven reproduced red and restored at `0e0a629fb` (`expected-red: OK`); S1's seven re-run on the merged tree, also OK.

## Gates
- Fix round at `0e0a629fb` (Node 22.23.5; full history fetched): typecheck clean; eslint and prettier clean on the changed
  files; `test:unit` 1432/1432 (`learn-tour` 8/8, `learn-guide` 9/9), `rental-customize-discovery` passed under the unchanged
  90 s sandbox compile limit (walkthrough 172 s total); `test/postgres/learn-guide.test.ts` 1/1 and
  `test/performance/page-budget.test.ts` 1/1 (sandbox recipe; both also as the expected-red baselines).
- `test:integration` 443/448 (2 skipped): the 3 reds (`billing-booking-possession` service-use review, `billing-rules`
  s3a-ii-b/-c reviews) fail identically on `aae9fe1a0` (S1's base) in a clean worktree here: environmental, not this packet.
- Not run here (review 9, owed to the train): other PostgreSQL shards, browser specs, contract tests. `scripts/regen-shared.mjs`
  absent: no new test file to register (the page-budget file is already in `postgres-commercial`).
- Full CI: not dispatched (instruction); rides a train after S1.

## Test it yourself
1. `node --import tsx --test test/unit/learn-tour.test.ts` (8 tests, under a minute).
2. `corepack pnpm dev`, open `/?guide=admin`, **Create Legal entity** → **Show me**: Companies opens, the link outlined. **Next
   step** through the fields to **Press Save**; on the form Save is outlined. Nothing is saved unless you press it.
3. **Archive Legal entity** → **Show me** → **Next step**: the banner says to open one; open a company; **Next step**: Archive
   is outlined on its page.
4. Open another page, then `/?guide`: the banner is still there. **End tour**: gone everywhere.
5. `/?guideTour=task:northstar.app:operation.legal_entity_create&role=nobody&step=0` answers 403.

## Filed
- "Show me" in Practice once S3 lands; tours for the signed-in pilot route with S1's; anchors for the owed buttons (claim 2) and
  tours for composition-run tasks; LEARN.md §6 "tour state in the link" → cookie.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"LEARN-1-S2","base":"51ed027630aa9e5d4c32047d7dbce59453d24cd3","head":"0e0a629fba58e4798cab9bc981fd178ef649de42","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/guide-tour.ts","apps/web/src/role-guide.ts","apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","package.json","packages/postgres-provider/src/customization-service.ts","test/architecture/repository-hygiene.test.ts","test/evidence/LEARN-1-S2.expected-red.json","test/fixtures/section-blocks-s1/golden-renders.json","test/helpers/reachability-producers.ts","test/integration/surface-data-binding.test.ts","test/performance/page-budget.test.ts","test/postgres/learn-guide.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"apps/web/src/guide-tour.ts","name":"renderGuideTourBanner"},{"path":"apps/web/src/guide-tour.ts","name":"withGuideTourBanner"},{"path":"apps/web/src/guide-tour.ts","name":"guideTourDestination"},{"path":"apps/web/src/guide-tour.ts","name":"parseGuideTourValue"},{"path":"apps/web/src/guide-tour.ts","name":"safeReturnPath"},{"path":"apps/web/src/guide-tour.ts","name":"GUIDE_TOUR_SCRIPT"},{"path":"apps/web/src/app-server.ts","name":"withTourOnPage"},{"path":"apps/web/src/app-server.ts","name":"rememberTourTask"}]}
```
