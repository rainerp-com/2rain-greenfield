# APPROVAL-COMPOSES-1 — A record with a staff approval also takes, holds and puts back stock, and only after the approval

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Packet P1 of `docs/design-notes/SMALLEST-CAPABILITY-SET.md` §4.2 (C4 × lifecycle). Branch `packet/APPROVAL-COMPOSES-1` from `claude/batch-241` `fc2b52794`. CI tier: pending full.
No migration, permission or grant. **The tree now changes the posting kernel** (`inventory-posting-service.ts`): CUSTOM-RESERVATION-SOURCE-1's relief (merged) plus this round's put-back re-hold branch and two read-back tolerances; kernel edits kept minimal (see that record). Critical: approval, stock, posting.
Combined lane: merged `origin/packet/CUSTOM-RESERVATION-SOURCE-1` at its tip `8dc83c4b6` (`d80a76ee3`; one conflict in `packages/customization/src/line-stock-draft.ts`, both sides kept) and finished both packets' reviews here; that packet's record is updated on this branch. An earlier session's record-only commits (`d3d35a6c4`, `8f10236d3`) were merged (`d3a0cd4f5`) and are superseded by this record.

## Today, missing, slice (≤20 lines)
- **Exists.** `requireApproval` puts `moveApproval` on a transition; the generic writer consumes the decision in the move's own transaction (X30). `declareLineStock` mints slip, return and draft step; "nothing waiting" and the hold run in that same transaction.
- **Slice.** An approval gates a generic move, so it is not a "mover". `take.inStates`: the steps in which Take and Put back work; every move out of them refuses while a slip waits (`takeIn.leaveMoves`, exact at compile). `lineStockApprovalGate`: a state is after approval when every way in crosses an approved move; drives the form mark, sentence, apply, and compile against `host.beforeApproval`. Reader rung 130.
- **Open (not built).** Row 25's receipt side (S08 not met). A Take button hidden outside its steps. Changing a binding after declaration (see "way out").

## Orchestrator rulings (2026-12-18) -> what is built
- (a) Cancel always releases: every move into a *release state* (`lineStockReleaseStates`: no move out of it leads on — to a state farther from the start, or one that can never come back) releases, whether or not the state has a Reopen. A Reopen into a holding step holds again (`hold.reholdMoves`, compile-exact), refusing plainly when short: "…Nothing was held. This move holds the stock again, so it waits until that much is free."
- (b) Put-back: a confirmed return of a record in a `hold.holdingStates` step is held again in the posting transaction; Put back says "When <slip> is put back, the parts that come back are held for this record again."
- (c) A declined approval releases the hold placed before it in the decision's own transaction (`releaseLineStockHoldsOnDecline`), unless the record is at a take step. **Gap:** a decision is not a governed write (no trust outbox to seal an occurrence), so this one release writes no transition row; its reason says "Released when the approval was declined". Follow-up: route the decision through the trust service.
- (d) Only moves into a release state, a move back to the start, or an owner-chosen release release; a move between two steps that both lead on (Requested -> Under review) keeps the hold. The earlier "every move out of the take steps releases" clause is removed.

## Review item -> what changed (a1dd13e4c review)
- D1 stale engine: merged the dependency's final tip; Take keeps the hold (`['6']` after Take, `[]` after the post); Reject asserts exactly one Released row with one Active -> Released transition row. Reran `line-stock-hold`, `line-stock-hold-window`, `approval-composes`, unit, and every expected-red entry of both manifests; `regen-shared --check` current (no rung change this round: hold 129, take-in 130).
- L2 dead box: `lineStockTakeInChoices` hold boxes filter `!m.ends` (asserted: no `hold_early` box for Reject).
- L3 release sentence: superseded by ruling (d); sentence and AI guidance say what releases and that a move between two steps that both lead on keeps it; unit case Requested -> Under review pinned.
- L4 hold half of the gate: control `approval-composes-gate-apply-hold`.
- Take modes beside an approval: only the button can carry steps, so apply answers "Choose the steps in which Take works" for any other mode (loud).
- Way out: a later approval, or a lifecycle change that moves the release, holding or after-approval states, fails compile (`lineStock.approval` / `lineStock.hold`). The change is refused at review and the live release keeps working; a binding cannot be redeclared today (pre-tenant: re-baseline; follow-up: re-derive on a lifecycle change with a fresh review).
- Earlier low 4: a slip waits only in a take step (leave moves refuse while it waits); the slip's own Discard is a slip move with no record-state guard and works there (hold-window "a discarded or stale slip" discards by hand).
- Earlier items 1–3, low 5, self-decision: unchanged and sound (see the review); `selfRefused` and a DECLINED decision are asserted on PostgreSQL.

## Requirement rows proven on owner-built records
- Row 12 (parts on an approved job): H25, H25b with take steps after the approval; PostgreSQL `approval-composes`.
- Row 25 approval side: S08 compiled with steps. Receipt side open.

## Protected engine guarantees relied on
X30 single state writer, `move_approval_consume`/`_decide` (0119, unchanged); posting kernel stock identity locks and live-reservation check (relief credited, hold relief read back); trust-service receipt replay.

## Controls (`test/evidence/APPROVAL-COMPOSES-1.expected-red.json`, all run red)
`unapproved-take`, `replay-holds-once`, `revoked-approver`, `leave-while-waiting`, `leave-moves-exact`, `gate-compile`, `gate-apply`, `put-back-waits`; replaced `reject-releases` (its clause was removed by ruling d; now the derived release move); new `decline-releases`, `gate-apply-hold`, `keeps-between-steps`, `cancel-with-reopen-releases` (prefix `approval-composes-`). Kernel half and defects 1–2: the reservation manifest's `hold-relief-credit`, `hold-relief-applied`, `hold-relief-record-lock`, `hold-put-back-held-again`, `hold-reopen-holds-again`.

## Gates (lane, at the code head below)
Typecheck clean (`NODE_OPTIONS=--max-old-space-size=5120`). ESLint and Prettier clean on every touched file. `regen-shared --check` current.
Unit: 382/382 across 15 files (approval-composes 12/12, line-stock-hold 4/4, line-stock-customize, customize screen and forms, AI drafts and parity, handyman and dist discovery, reservation source, sales definition, posting requirements, customization, `record-state-writers`, `record-creation-writers`).
PostgreSQL: `approval-composes` 8/8 (7 cases), `line-stock-hold-window` 11/11 (10 cases; rerun inside each control's restored run after the race case was hardened), `line-stock-hold` 8/8, `line-stock` 14/14.
Expected-red, official runner (`test/helpers/expected-red.mjs run`), both manifests: 26/26 red as declared and restored green (17 at `fa86f80d7`; the 9 on `line-stock-hold-window` plus `hold-put-back-held-again` at `ec6c67896`; nothing those 17 run changed in between).
Not run: full CI, browser suites, `repository-hygiene` matrix lock (needs real `docker ps`).

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/approval-composes.test.ts` (about 5 minutes, 7 cases).
2. `node --import tsx --test test/unit/approval-composes.test.ts test/unit/line-stock-hold.test.ts`.
3. In Customize: Repair order Open -> Parts used -> Done -> Invoiced, with Submit (Open -> Requested), Start (Requested -> Parts used) and Reject; staff approval on Parts used and Start. "Lines take stock": tick Parts used and Done, Hold at Submit, allow that hold before the approval. Submit holds; decline Start: the hold is gone. Approve, Take, confirm, put back at Done: the parts are held again.

## Decisions (one line each)
- Release states come from the lifecycle's shape, not labels or colours; the change card names every releasing move.
- Ruling (c) releases without a transition row rather than not at all (stock freed now; gap listed).
- Kept `lineStockEndingMoves` as the one derivation for apply, mint, compile and the form.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"APPROVAL-COMPOSES-1","base":"a1dd13e4c618eb4026b93d95c01da34bb1c29e9c","head":"ec6c678960ebaffbcba01aab9f54a8c0ba003a22","changedPaths":["apps/web/src/customize-screen.ts","packages/canonical-model/src/line-stock.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply/line-stock.ts","packages/customization/src/line-stock-draft.ts","packages/postgres-provider/src/fulfillment-lifecycle.ts","packages/postgres-provider/src/inventory-posting-service.ts","packages/postgres-provider/src/line-stock-draft.ts","packages/postgres-provider/src/line-stock-hold.ts","packages/postgres-provider/src/move-approval-service.ts","test/architecture/record-creation-writers.test.ts","test/architecture/record-state-writers.test.ts","test/evidence/APPROVAL-COMPOSES-1.expected-red.json","test/evidence/CUSTOM-RESERVATION-SOURCE-1.expected-red.json","test/helpers/line-stock-world.ts","test/postgres/approval-composes.test.ts","test/postgres/line-stock-hold-window.test.ts","test/postgres/line-stock-hold.test.ts","test/unit/approval-composes.test.ts","test/unit/line-stock-hold.test.ts"],"symbols":[{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockReleaseStates"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockHoldingStates"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockReholdMoves"},{"path":"packages/postgres-provider/src/line-stock-hold.ts","name":"planLineStockPutBackHold"},{"path":"packages/postgres-provider/src/line-stock-hold.ts","name":"releaseLineStockHoldsOnDecline"},{"path":"packages/postgres-provider/src/line-stock-hold.ts","name":"lineStockRecordHolds"},{"path":"packages/postgres-provider/src/line-stock-hold.ts","name":"planLineStockHoldRelief"}]}
```
