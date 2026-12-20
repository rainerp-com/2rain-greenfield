# MOVE-KIND-1 — An owner says a lifecycle move cancels the record; the platform stops guessing from its label

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Branch `packet/MOVE-KIND-1` from `packet/APPROVAL-COMPOSES-1` `b56548171`. No migration, permission, grant, reader rung or runtime change. Critical: none (kernel, activation, posting untouched); shard 112 taken (provisional).
CI tier: full https://github.com/arpabove/arp/actions/runs/50594610357

## Today, missing, slice (≤20 lines)
- **Exists.** A transition has `label`, `fromState`, `toState`, optional `approval`/`linkedSteps` (`canonical-model/src/schemas.ts` `transitionDefinition`); nothing says what a move means. `terminal` = "no move leaves"; a state `role` is a colour. The hold reads only owner-declared `placeMoves`/`releaseMoves` (`line-stock.ts`, rule A), so an undeclared Cancel whose step had a Reopen kept its hold, and a declined Cancel request released when Reopen led to a take step (APPROVAL-COMPOSES-1 follow-up iii; ruling 2 withdrawn for want of a stored fact).
- **Missing.** A stored, owner-declared meaning; a way to declare it on an existing move; a `heldLinesLabel` that cannot throw (it parsed every binding; the catalog hid the whole form on a throw).
- **Slice.** `meaning: 'cancels'` (enum `TRANSITION_MEANINGS`, one value; absent stays absent, so every release keeps its bytes). Set by the owner only: `cancels: true` on `declareLifecycle`/`extendLifecycle` transitions; for an existing move, the existing kind `extendLifecycle` widened with `meanings: [{action, cancels}]` (alone in its change). Effects: apply adds every cancelling move to a hold's releases and re-derives the hold facts (`apply/move-meaning.ts`); compile refuses a hold that leaves one out (`lineStock.cancelKeepsHold`); `lineStockDeclineMoves` never lists a cancelling move; a cancelling move cannot hold.
- **Follow-ups (not built).** Effect 2 list below; more kinds (pause, completes); re-declaring a hold binding after adding moves (APPROVAL-COMPOSES-1 i) stays open: the meaning path re-derives only the hold facts.

## What it does to records in flight (the narrow re-declaration path)
A record that holds stock now keeps it until its next move (the release runs on the move, never retroactively); a record already in the cancelled step keeps what it holds until it moves on, and the review card says so (owner ruling 1). A pending request for the move, once declined, no longer releases. Taking the kind back keeps the move as a declared release. If the re-derived hold breaks rule B(i) (a way into a take step with nothing held) the change is refused with the hold's plain sentence and nothing changes. Proven on PostgreSQL (JOB MK-2).

## Customize and the AI drafter
- "States and actions" rows: a box "This move cancels the record" with the one-sentence explanation (`MOVE_KIND_SENTENCES.cancels`). New form "What <record> moves mean" (one box per existing move, ticked when declared). A label reading like a cancellation (Cancel, Void, Withdraw, Abandon; `looksLikeCancellation`) shows a suggestion on the form and the review card; nothing ticks it. The review card says what each changed move now means and which hold release it adds.
- The AI drafter proposes the same `extendLifecycle` member (guidance updated; no new exception). Parity row `screen declareMoveKinds`: measured, same bytes.
- Hold form: a cancelling move's release box is shown ticked and fixed, and it is not offered as a hold.
- Line tables are not in the form; a line table's own move cannot be marked (owner ruling 2; refused by name in apply and compile).

## Hold card, sentence by sentence (`lineStockHoldSentence`)
Removed "the record keeps its stock through any move not named here, even one that cancels it" (false for a marked move) and "No other move holds or releases it" without the approval exception (false: the approved move re-holds). Added: the cancelling moves among the releases and that they release even with a way back; put-back re-holds only at a step held on every way in, at most what the open lines need; a decline releases only for a move on toward a take step while waiting before the approval. Each checked against `line-stock-hold.ts` (`roleOf`, place, `planLineStockPutBackHold`, `releaseLineStockHoldsOnDecline`, `declinePending`).

## Effect 2 — other places that guess or ignore cancellation (listed, not built)
- Bookings `customization/src/booking-states.ts:438-439`: a booking "stays booked" when the owner moves on, even when cancelled. Recommend: a cancelling move cancels the owner's open bookings (or the sentence says it does not). `:120-123` offers states entered only by cancelling moves as "may be booked in": drop them. `booking-slot-tasks-draft.ts:155`: Hold/Confirm offered in every owner state: default out of cancelled states.
- Linked moves `customization/src/linked-step.ts:166-178`, `canonical-model/src/linked-step.ts:259`, `compiler/src/linked-step-admission.ts:78-88`: a Cancel can trigger a forward step on the linked record. Recommend: refuse a cancelling trigger unless its target move also cancels. `customization/src/linked-document-draft.ts:699-704` (guess): drafts a Cancel move recognised only by label and a `blocked` role; recommend it carries `meaning: 'cancels'`.
- Billing sources `postgres-provider/src/billing-quote.ts:577`, `billing-generate.ts:388`: cycles stay due after the billed record is cancelled (nothing reads its lifecycle). Recommend: a cancelling move ends due cycles at that moment and withdraws open drafts (as `billing-charge-set.ts:236` withdraw).
- Waiting tasks `customization/src/guard-move.ts:295-300`: a guard binds every move into its state, so a Cancel can be made to wait for another record. Recommend: never guard a cancelling move. `postgres-provider/src/workflow-consumer.ts:126-129`: triggers match states only; recommend a trigger may match or exclude cancelling moves.

## Existing tests changed (none weakened)
`approval-composes.test.ts`: four card assertions now match the corrected sentences (same facts: lists, approval exception, re-hold condition). `ai-builder-parity.test.ts`: one measured row added. This round, `move-kind.test.ts`: the Pause refusal now asserts the M3 sentence exactly (plus that the unfollowable advice is gone), and the card and preview assertions match the longer sentences (stricter, same facts). Controls `approval-composes-rule-a-declared-only` and `-decline-toward-take` re-pointed at the moved text with the same mutants, both red again (below).

## Gates (lane, code head `dddd5eaf2`; this round)
Node 22.23.5 (the pin 22.22.2 is not installed here). Typecheck (5120 MB) clean; ESLint and Prettier clean on all touched files; `regen-shared --check` clean; `preflight-language-coverage` passes (build mode, ledger `b996df2b…`).
Unit: `move-kind` 16/16; twelve files 185/185 (move-kind, approval-composes, line-stock-hold, customize-forms, ai-builder-parity, customize-screen, line-stock-customize, x30-approval-block, linked-step, language ledger and credit, apply-split-digests); six more 176/186: the 10 failing cases are all in `customization.test.ts` and all fail on `git show 9853af4f…` (this clone is shallow); environment, not this change.
PostgreSQL (sandbox, fake-docker): `test/postgres/move-kind.test.ts` 7/7 (6 cases, 412 s), with the new case. Not run: other PostgreSQL files (no runtime change).
Expected-red (official runner, at `dddd5eaf2`): all 11 entries (10 unit, 1 PostgreSQL restored green at 7/7) red and restored, and the 2 re-pointed APPROVAL-COMPOSES-1 entries red again (L8); `validate` OK (3940 entries, 342 manifests).
Earlier round (code `89f403292`): numbers as recorded then; superseded where re-run above.

## Controls (`test/evidence/MOVE-KIND-1.expected-red.json`, 11 entries)
`move-kind-cancel-keeps-hold-apply`, `-compile`, (PostgreSQL) `move-kind-stored-meaning-ignored`, and `move-kind-new-action-keeps-hold` (M1): a cancelling move that keeps its hold. `move-kind-declined-cancel-releases`: a declined cancel request that releases (derivation level; in real flows the move is already a release, so no PostgreSQL case kills it, L7). `move-kind-label-guess` and `-label-guess-extend`: a label guess at either write site. `move-kind-line-table-mark-extend`, `-declare`, `-compile` (M2) and `move-kind-cannot-mark-yet` (M3).

## Review r7 (ACCEPT `63f12cabb`) -> what changed
- M1: `extendLifecycle` calls `rederiveHoldsForMeanings` when a new action is ticked; unit case + control. Limit stated: on a type whose Take is limited to steps, adding any action, ticked or not, still fails compile on `lineStock.takeIn`/`lineStock.hold` (APPROVAL-COMPOSES-1 follow-up i, unchanged); the case is proven on a hold without take steps.
- M2 (ruling 2): line tables left out of `moveKindTargets`; `declareLifecycle`/`extendLifecycle` refuse a ticked line-table move or meaning (`MOVE_KIND_SENTENCES.lineTable`); compile rule `transition.meaning.lineTable` (`moveMeaningProblem`). Unit case + 3 controls.
- M3: no owner action exists (an existing hold's moves cannot be changed), so the refusal says so in its own sentence (`cannotMarkYet`: which later move would have to hold, and to leave the move unmarked). Existing exact assertion moved to it; control.
- L1 (ruling 1): review card and form preview say a record already in the target step keeps its stock; nothing is released at publish. L2 (ruling 3): the tick card says unticking keeps the release.
- L3: the form posts each box's shown state (`shown:` fields); a stale form changes only what the owner changed. Unit case.
- L4, L5, L9, L10: no change (accepted as written; L9 pre-existing). L6: no change; claim 1 rests on structure. L8: both re-pointed controls re-run red (below).
- L7: second label-guess control on the `extendLifecycle` write site; the declined-cancel control's scope stated above.
- Pending request across the publish: PostgreSQL case added (requested before, declined after: hold kept).
- Language coverage: decision files `CUSTOM-RESERVATION-SOURCE-1.json` (`hold.$presence`) and `APPROVAL-COMPOSES-1.json` (six kinds), all `unobserved` (no G2 corpus package declares them; unit and PostgreSQL tests named in each).

## Test it yourself
1. `node --import tsx --test test/unit/move-kind.test.ts` (16 cases, about a minute).
2. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/move-kind.test.ts` (about 7 minutes).
3. In Customize: build a record with Submit, Start (needs approval), Withdraw (needs approval) into Withdrawn, Revive back to the working step; hold stock at Submit and Revive. Open "What Repair order moves mean": Withdraw carries a suggestion, unticked. Tick it and review: the card says Withdraw now releases the held stock. Afterwards a declined Withdraw keeps the stock; an approved Withdraw frees it.

## Decisions (one line each)
- Field name `meaning` (enum), not `kind`, which is the node discriminator; more meanings join the enum.
- Existing moves are declared through `extendLifecycle.meanings` (widened kind), alone in its change, not a new change kind.
- A cancelling move joins the stored `releaseMoves` (a declared fact, not a shape guess), so the runtime and reader rung are unchanged.
- Taking the kind back does not remove the release it added; the card says so.
- Suggestions come from a word list shown to the owner only; nothing stores it.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"MOVE-KIND-1","base":"b5654817119d7f6918093755d9d356b2c0625b41","head":"dddd5eaf20506e420d91a917271c985a08a683ee","changedPaths":["apps/web/src/customize-screen.ts","package.json","packages/canonical-model/src/index.ts","packages/canonical-model/src/line-stock.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply/lifecycle.ts","packages/customization/src/apply/line-stock.ts","packages/customization/src/apply/move-meaning.ts","packages/customization/src/index.ts","packages/customization/src/line-stock-draft.ts","packages/customization/src/move-kind.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","test/architecture/repository-hygiene.test.ts","test/evidence/APPROVAL-COMPOSES-1.expected-red.json","test/evidence/MOVE-KIND-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/APPROVAL-COMPOSES-1.json","test/fixtures/g2/language-conformance/decisions/CUSTOM-RESERVATION-SOURCE-1.json","test/fixtures/g2/language-conformance/decisions/MOVE-KIND-1.json","test/helpers/reachability-producers.ts","test/postgres/move-kind.test.ts","test/unit/ai-builder-parity.test.ts","test/unit/approval-composes.test.ts","test/unit/move-kind.test.ts"],"symbols":[{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockCancellingMoves"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockDeclineMoves"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockDeclarationProblem"},{"path":"packages/customization/src/apply/move-meaning.ts","name":"rederiveHoldsForMeanings"},{"path":"packages/customization/src/apply/move-meaning.ts","name":"releasesWithCancels"},{"path":"packages/customization/src/apply/lifecycle.ts","name":"extendLifecycle"},{"path":"packages/customization/src/apply/line-stock.ts","name":"heldLinesLabel"},{"path":"packages/customization/src/line-stock-draft.ts","name":"lineStockHoldSentence"},{"path":"packages/customization/src/move-kind.ts","name":"moveKindTargets"},{"path":"packages/canonical-model/src/line-stock.ts","name":"moveMeaningProblem"},{"path":"packages/customization/src/move-kind.ts","name":"draftMoveKinds"}]}
```
