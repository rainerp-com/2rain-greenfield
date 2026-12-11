# LEARN-1-S2 — "Show me": guided tours over the real screens, built from the role guide

Status: AMENDED (built; full CI rides an integration train; review owed)
CI tier: full (pending)
Tier Standard (renderer attributes and a read-only route; note §6). Branch `packet/LEARN-1-S2` cut from `packet/LEARN-1-S1`
(instruction; AGENTS §3's "never stacked" is overridden by the owner's slice order, and S1 integrates first). No migration.
Stops: none. PostgreSQL coverage rides S1's file on shard 72.

**For a shop owner:** every task on a role's guide page has **Show me**. It opens the screen the first step names and puts a
banner on top: "step 1 of 5 — Open Companies.", with the real link outlined. **Next step**, **Back** and **End tour** move it.
Leave and come back later: the tour is still there on every screen until you end it. It only points; it never presses anything.

## Claims
1. Tours are built from the same guide document as S1: each step's anchor (`surfaceId`, `fieldId`, `operationId`) comes from the
   guide JSON; no selector is made up (note §6).
2. The renderers put the anchors on the real elements: `data-action-id` on every command button (capability command, lifecycle,
   record form Save, composition action, linked-step door, custom actions), `data-nav-id` on navigation links, `data-surface-id`
   on the page grid; `data-field-id` already existed. A conformance test fails for a command button without one (amendment 5).
3. Resumable and skippable: the place is one `HttpOnly; SameSite=Lax` cookie `northstar-guide-tour=<role>|<task>|<step>`; every
   shell page and the guide page show the banner while it is set; End tour clears it (`Max-Age=0`).
4. Never changes data: the tour route is GET-only and answers a redirect; the banner holds links, no form or button; the one
   script (admitted by its sha256 under the existing CSP, no `unsafe-inline`) only outlines and scrolls, never clicks, focuses,
   submits or fetches.
5. The tour route decides through S1's `openRoleGuide` (C2): a role the person may not read is 403, an unknown task or step 404,
   and neither sets the cookie. A return link must be a same-origin `/?` path.

## Decisions (one line each)
- State in a cookie rather than the link alone, so a tour survives clicking through the real app (resumable).
- A step whose anchor is not on the current screen says "This is not on this screen…" instead of guessing.
- The board's destination `<select>` (`board.ts:528`) is a choice, not a button; it carries no action anchor in S2.
- "Show me in Practice" waits for S3 (note §6); S2 tours run on the screens the person is on.

## Controls (`test/evidence/LEARN-1-S2.expected-red.json`, 4)
`learn-tour-script-clicks` · `learn-tour-open-redirect` · `learn-tour-end-keeps-cookie` · `learn-tour-command-button-unanchored`.
All four reproduced red and restored locally (`expected-red: OK`).

## Gates
- Local (Node 22.23.5; pinned 22.22.2): typecheck, eslint and prettier clean on the changed files; `learn-tour.test.ts` 6/6;
  `test/postgres/learn-guide.test.ts` 1/1 with the tour scene (81 s, sandbox recipe): Show me 303 + cookie, banner on the real
  list with its `data-nav-id`/`data-surface-id`, Save carries the create's `data-action-id`, resume on `/?guide`, 403/404 set no
  cookie, End tour clears it.
- `test:unit` 1421/1427 on `b53c99174`; the 6 reds were the web colour-literal ratchet (`#d97706` in the tour script), fixed in
  `9cb937c36` (system `Highlight`) and that file re-run 6/6; `rental-customize-discovery` passed (unchanged 90 s limit).
- `test:integration` 445/448: the 3 reds (`billing-booking-possession` service-use digest, `billing-rules` s3a-ii-b/-c digests)
  fail identically on `origin/main` here — digests measured under Node 22.22.2 zone data; environmental.
- Renderer pins updated deliberately: section-blocks goldens regenerated (only the new anchor attributes differ, checked line by
  line), three `surface-data-binding` regexes accept the new attribute.
- Full CI: not dispatched (instruction); rides an integration train after S1.

## Test it yourself
1. `node --import tsx --test test/unit/learn-tour.test.ts` (6 tests, under a minute).
2. `corepack pnpm dev`, open `/?guide=admin`, find **Create Legal entity**, press **Show me**: the Companies list opens with the
   banner and the Companies link outlined. Press **Next step** through the fields to **Press Create**; on the form the Save button
   is outlined. Nothing is saved unless you press Save yourself.
3. Open another page, then `/?guide`: the banner is still there at the same step. Press **End tour**: it is gone everywhere.
4. `/?guideTour=task:northstar.app:operation.legal_entity_create&role=nobody&step=0` answers 403.

## Filed
- "Show me" opens in Practice once S3 lands; tours for the signed-in pilot route with S1's.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"LEARN-1-S2","base":"c4367243b4d1a6db3d214994de7e8a32c1636e16","head":"9cb937c363ce3bff7230666a4c2cb135c813390a","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/guide-tour.ts","apps/web/src/role-guide.ts","apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","package.json","test/architecture/repository-hygiene.test.ts","test/evidence/LEARN-1-S2.expected-red.json","test/fixtures/section-blocks-s1/golden-renders.json","test/helpers/reachability-producers.ts","test/integration/surface-data-binding.test.ts","test/postgres/learn-guide.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"apps/web/src/guide-tour.ts","name":"renderGuideTourBanner"},{"path":"apps/web/src/guide-tour.ts","name":"withGuideTourBanner"},{"path":"apps/web/src/guide-tour.ts","name":"parseGuideTourValue"},{"path":"apps/web/src/guide-tour.ts","name":"safeReturnPath"},{"path":"apps/web/src/guide-tour.ts","name":"GUIDE_TOUR_SCRIPT"},{"path":"apps/web/src/app-server.ts","name":"withTourOnPage"}]}
```
