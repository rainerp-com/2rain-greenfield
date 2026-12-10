# RUNNING-CHARGE-1 — a running charge column on lists, from the bound rate plan

Status: STOP — the 50-row running charge read measured 3695 ms on the CI PostgreSQL shard (budget 3 s, design note §3: "If measured above that, STOP and ship nothing rather than raise the cap")
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48615944662
Branch `packet/RUNNING-CHARGE-1`, draft PR #261. Design: `docs/design-notes/RUNNING-CHARGE.md` (fork A). No migration. Surface rung 107 is provisional (`node scripts/renumber-rungs.mjs` at merge). PostgreSQL shard 96.

## Claims
1. A declared List column may carry `charge: { query }`: the cell is the running charge (before tax) the bound plan's quote query returns for the row. The canonical model admits it only over an active `get` of the List's own record type whose read model is the billing quote, named by a plan's `bindings.quoteQueryId`, as an unsorted `money` value, on a List of at most 50 rows a page.
2. `SemanticQueryGateway.readRunningCharges` reads the page's records through that quote with the viewer's own request view: at most 50 distinct records, 4 at a time, each row independent. Without the quote grant the column is `withheld` (omitted, never zero); a refused row is a blank cell with the quote's reason as tooltip.
3. The number is the quote's own: the sum of its lines' entitlement cents (`runningChargeOf`), equal to what Generate drafts. Shown only: no write, no lock, no posting.
4. Customize `saveListView` takes `runningCharge: { plan }`; it adds one column per plan (reused by later views), caps the page at 50, and refuses a plan not bound to the list's record type ("Choose a rate plan bound to this list's record type."). Screen form, drafter entry (targets list the bound plans), preview sentence and authoring rule follow.
5. A release with a charge column lifts the surface floor to `RUNNING_CHARGE_SURFACE_READER`; the release repository refuses a mismatch either way (`RUNNING_CHARGE_READER_MISMATCH`).
6. Discovery S34 is accepted (with S34b refused in words) as an uncompiled probe over the S18 binding.

## Why STOP (design note §3, adopted by the ruling; AGENTS.md §3(d))
- Full run 48615944662 (head 670fd986e): shard 96 `a 50-row page reads within the 3 s budget` failed: 50 rows took 3695 ms (local PostgreSQL 16: 915-943 ms). The other three PostgreSQL cases passed in CI.
- Cause, measured locally with statement logging: one quote read is about 10 transactions (about 7 policy-version reads, record and company reads, the terms read). That is the existing quote path, unchanged; 50 rows at concurrency 4 is about 13 rounds of it.
- The cap (50), concurrency (4) and budget (3 s) are the ruling's; none was raised and the assertion stands.
- Options: (A) one read snapshot and one authorization per page for the quote reads (a batched `billingServiceReview`; keeps 50 rows, est. M, touches the quote read path); (B) a product ruling on a smaller page for lists with the column (about 25 rows fits the measured cost); (C) a product ruling on the budget. Recommendation: A.
- Same run, not this packet's: Unit `the quote binding compiles` (S18 probe) hit the 90 s sandbox limit (main's run took 116 s for its two compiles; locally main 83 s, branch 78 s for that test: runner variance at the COMPILE-PERF-1 limit). Architecture: four inventory pins (unit file list, shard 96 in `test:postgres`/run-matrix, language-coverage decision) fixed at dc35e1e7f, verified locally, not yet re-run in CI.

## Controls
- `running-charge-quote-grant` (`test/evidence/RUNNING-CHARGE-1.expected-red.json`): the column judged under the list's read grant instead of the viewer's quote grant -> "hidden without the quote grant" fails ("a viewer without the quote grant must not get the column"). Reproduced red and restored locally (`expected-red.mjs run`: 1 killed, 5 passing restored).

## Gates
- Local: typecheck, eslint, prettier; `test/unit/running-charge.test.ts` 4/4; `rental-customize-discovery` 52/52; reader-rung registry, surface-list, ai-draft, customize-screen, viewer-filters, customization-upgrade 146/146; test-reachability 20/20; language conformance 29/29; `test/postgres/billing-running-charge.test.ts` 5/5 on local PostgreSQL 16 (50 rows read in 915 ms, budget 3 s); expected-red validate OK.
- Schema snapshots regenerated locally: no change from this packet (fresh-tenant identical; `db/schema.snapshot.json` only reordered an existing overload, a local collation artifact, discarded).
- Full CI: line 4. The first dispatch (48609030979) was cancelled while queued: a local run found the release-routing gateway did not override `readRunningCharges` (fixed in 353f8de74). The second (48609796790) was cancelled when main moved (#230): merged origin/main at 670fd986e (two-parent; shard 76 went to LINK-SET-LATER-S1, 96 kept, 77-95 reserved) and re-dispatched.

## Test it yourself
1. Customize -> Bind a rate plan to your rental order type (Bind rate plan), publish its prices.
2. Customize -> Save a list view -> your rental orders list. Name it "On rent", Status = Out, and under "Running charge" choose the plan. Draft: the preview says the column is the plan's quote for each row shown, seen only by people allowed to see the quote. Publish.
3. Open the list, tab "On rent": a "Running charge (before tax)" column shows e.g. "210.00 CAD"; a row with nothing due shows "—" with the reason on hover.
4. As someone without the quote grant the column is not there at all (never 0.00). Generate charges on a row: the drafted amount equals the column.

## Decisions
- Ruling (orchestrator, 2026-12-10 17:14Z): the STOP was upheld and resolved as fork (A), server fan-out in the list gateway (design note §3): cap 50, concurrency 4, blank cell + reason, column omitted without the quote grant. Built as ruled.
- One round trip: the page is server-rendered with its charges; no lazy web route was needed ("web endpoint/cell as needed").
- No new capability id: the column binds the already-required quote capability (`charge.query`); the surface rung is what an older reader refuses. The gateway method is the list read executor.
- Patch key is `runningCharge: { plan }` beside `columns` (not a column-kind entry), so existing column lists, drafts and replays are unchanged.
- An arrears plan's quote covers closed cycles only: before a cycle closes the cell says "Nothing is due yet: no billing period has closed." (no second formula).
- A page read in more than one company reads no charge (each quote is one company's); export and queue previews leave the column out.
- Shard 82 is not a billing shard (billing runs in 58/65); 96 was unused across origin/main and all 398 origin/packet/* branches; 76-95 reserved for parallel lanes in the reachability test.
- The red probe uses the list grant: the gateway holds no system view to substitute for the viewer's; the per-row reads stay under the viewer's view.
- S34 flipped to accepted as a `keep: false` probe: it is not added to the walkthrough's isolated compile (COMPILE-PERF-1), so the flip adds no work there.
- Merged origin/main first: no-op, main (1875077fb) was already merged at 2f5aa984; merged again after #230 at 670fd986e.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"RUNNING-CHARGE-1","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"670fd986e9ee00da190efafee6c47a791cfa6a5f","changedPaths":[".github/workflows/ci.yml","apps/web/src/component-registry.ts","apps/web/src/customize-screen.ts","apps/web/src/list-declaration.ts","apps/web/src/surface-launcher.ts","apps/web/src/surface-runtime.ts","package.json","packages/canonical-model/src/billing-running-charge.ts","packages/canonical-model/src/billing.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/canonical-model/src/surface-list.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply/list-view.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/postgres-provider/src/release-repository.ts","packages/postgres-provider/src/serving-gateways.ts","packages/runtime/src/semantic-query-gateway.ts","test/architecture/test-reachability.test.ts","test/evidence/RUNNING-CHARGE-1.expected-red.json","test/helpers/billing-drafts-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/billing-running-charge.test.ts","test/unit/rental-customize-discovery.test.ts","test/unit/running-charge.test.ts"],"symbols":[{"path":"packages/runtime/src/semantic-query-gateway.ts","name":"runningChargeRefusal"},{"path":"packages/runtime/src/semantic-query-gateway.ts","name":"RUNNING_CHARGE_CONCURRENCY"},{"path":"packages/canonical-model/src/surface-list.ts","name":"runningChargeProblem"},{"path":"packages/canonical-model/src/surface-list.ts","name":"listNeedsRunningChargeReader"},{"path":"packages/canonical-model/src/billing-running-charge.ts","name":"runningChargeOf"},{"path":"packages/customization/src/apply/list-view.ts","name":"runningChargeColumn"}]}
```
