# SDG-S3b — "Mine" through one link: "My stops" shows the stops of the trips the person looking drives

Status: AMENDED (built; full CI rides an integration train; review owed)
CI tier: full (pending)

Build lane, 2026-12-11, `packet/SDG-S3b` cut from `origin/main` `aae9fe1a0` (one trunk; NOT stacked on SDG-S3a). Design:
`SERVICE-DIST-GAPS.md` §3 "S3b" and A5 on `packet/SERVICE-DIST-GAPS-DESIGN`. **Tier Critical** (a new G16 linked-read consumer;
company isolation): silent harm = a stop of another driver, another company, or of a Trip the viewer may not read shown under
"mine". No §4 Critical pathspec touched. No migration. New query rung 19 (`MINE_THROUGH_QUERY_READER`). Stops taken: none. No PR.
**Integrates after SDG-S3a; re-merge expected** (both edit `listNeedsListFilterReader`, `targets.ts` mine options,
`list-view.ts` resolver, `render.ts` filter text, and append a scene to `test/postgres/link-set-later.test.ts`, shard 76:
300 -> 360 here, 420 with S3a, under 480).

**For a shop owner:** Save a view on Stops, tick "Only records where the Driver of the linked Trip is the person looking":
each driver sees the stops of the trips they drive. Someone who may not read Trips sees an empty view, never more.

## Claims
1. Shape: view filter `{ field: <Trip.Driver>, value: linkedRecord operand, through: { relation: <Stop.Trip>, query: <Trip list> } }`
   (optional v6 key, `schemas.ts`). Patch `saveListView` filter `{ field, viewer: 'linkedRecord', through }`; apply stores the
   hop and the Trip's own list query (`resolveMineThrough`).
2. Compile (canonical `validateSurfaceLists` `mineThrough`): `through` is an active to-one reference link of the listed type;
   `field` is the linked type's to-one link to the account-link entity; a company-owned target only from a company-owned,
   company-scoped list, read by its active, unfiltered (`true`), company-scoped q0 list; a shared target by an unscoped one.
   `mineThroughOptions` states the same rule over JSON, so Customize offers and admits only what compiles.
3. Reader rung: query rung 19 asked by the compiler (emission + completeness), the release repository and the runtime view
   loader (`request-runtime-view-service.ts`, a third floor check the brief did not name) from `declaresMineThrough`; the surface
   floor asks 94 (`listNeedsListFilterReader`). An older runtime refuses the release by name.
4. Runtime: the request names `through: { relationId, queryId }` (closed keys, linked-record operand only). The gateway decides the
   Trip list's read for the companies the list reads (`authorizeDependentRead`); DENY, an unaccepted predicate, or a scoped hop
   without companies => `readable: false`, the filter is `false` (view empty, not refused). The provider resolves both links
   against the pinned compiled relations (else `MODULE_LIST_FIELD_INVALID`) and adds one `EXISTS` join: same tenant and
   environment, live (not archived) Trip, Trip company = Stop company, Trip.Driver = the viewer's linked record. List and tab count.
5. Form, drafter, summary: picker offers "Driver of the linked Trip"; drafter catalog lists `Mine link <f> through <r> "<label>"`
   and the guidance names `through`; the change summary reads "Filter: the Driver of the linked Trip is the person looking".
   Assistant: read only, unchanged (a viewer-bound view is not an agent preset).

## Decisions
- Hop unreadable => empty view, not a refusal: the person may still open their Stops list (note: "view is empty").
- An archived Trip hides its stops from "mine" (G16: archived target unreadable).
- The canonical filter names the reader query explicitly (like reference columns), so the runtime authorizes a pinned query.
- Company crossing on the join is prevented by the link's company-carrying key (`sameEntity`) and the list scope; the join's
  company predicate is defence in depth and cannot be killed by a mutation (no control; stated, not claimed).
- Control dropped: passing no companies to the Trip decision fails CLOSED (policy denies), so it is not a red for C2.

## Controls (`test/evidence/SDG-S3b.expected-red.json`, 5, all reproduced `MUTATION_RED` and restored locally)
- `sdg-s3b-hop-unreadable-empty` -> C1 (PostgreSQL: Trip read revoked / granted only in another company => stops shown).
- `sdg-s3b-driver-predicate` -> C3 (PostgreSQL: driver A sees another driver's and an unassigned trip's stops).
- `sdg-s3b-compile-to-one` -> U1 (unit: a `through` that is not a to-one link of the Stop compiles).
- `sdg-s3b-compile-worker-link` -> U2 (unit: a `through` whose record has no such worker link compiles).
- `sdg-s3b-reader-rung` -> U3 (unit: rung 19 not registered, so this runtime's query maximum would not admit it).

## Gates (local, honest)
Node 22.23.5 (repo pins 22.22.2). `typecheck`, eslint, prettier on changed files clean. `test:unit` 1418/1418 (includes
`rental-customize-discovery` under its unchanged 90 s limit). `link-set-later.test.ts` 12/12 on the sandbox PostgreSQL recipe
(3m21s with the unit suite running alongside). Expected-red 5/5; `validate` OK. Architecture reachability/hygiene: only the
known no-docker matrix-lock failure. Full CI: none (`CI tier: full (pending)`).

Discovery steps flipped (recorded, tests not on main): L34b (`Only a link to your workers…` -> accepted, compiles).

## Test it yourself
1. `node --import tsx --test --test-name-pattern="SDG-S3b" test/unit/customization.test.ts` (~1 min): 3 pass — the view saves,
   is offered and drafted, compiles at query rung 19; bad hops are refused in words; the request carries the hop.
2. With Docker or the sandbox recipe: `node --import tsx --test --test-name-pattern=SDG-S3b test/postgres/link-set-later.test.ts`
   (~2 min): Driver A sees exactly A's two stops, B's after a relink, the second company's stop only there, and nothing once
   Trips are unreadable in the company read.
3. In the app: Customize -> Stops -> Save a view -> tick "Only records where the Driver of the linked Trip is the person looking".

## Filed
- Link names in the picker/summary fall back to the id's last word when no column shows the link (S3a's `linkLabel` replaces it at
  re-merge).
- G16 s3 asks the hop target read checked per company in scope; this decides it once for the scope set (as list figures do).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SDG-S3b","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"bb59bf1dc30740c066a918a643d95e26bd342262","changedPaths":["apps/web/src/customize-screen.ts","apps/web/src/list-declaration.ts","docs/execution/packets/SDG-S3b.md","packages/canonical-model/src/index.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/canonical-model/src/surface-list.ts","packages/compiler/src/compiler.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply/list-view.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/release-repository.ts","packages/postgres-provider/src/request-runtime-view-service.ts","packages/runtime/src/list-behavior/index.ts","packages/runtime/src/semantic-query-gateway.ts","test/evidence/SDG-S3b.expected-red.json","test/postgres/link-set-later.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/canonical-model/src/surface-list.ts","name":"mineThroughOptions"},{"path":"packages/canonical-model/src/surface-list.ts","name":"declaresMineThrough"},{"path":"packages/canonical-model/src/surface-list.ts","name":"MINE_THROUGH_QUERY_READER"}]}
```
