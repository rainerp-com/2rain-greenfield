# MOVE-KIND-1 — An owner says a lifecycle move cancels the record; the platform stops guessing from its label

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/MOVE-KIND-1` from `packet/APPROVAL-COMPOSES-1` `b56548171`. No migration, permission, grant, reader rung or runtime change. Critical: none (kernel, activation, posting untouched); shard 112 taken (provisional).

## Today, missing, slice (≤20 lines)
- **Exists.** A transition has `label`, `fromState`, `toState`, optional `approval`/`linkedSteps` (`canonical-model/src/schemas.ts` `transitionDefinition`); nothing says what a move means. `terminal` = "no move leaves"; a state `role` is a colour. The hold reads only owner-declared `placeMoves`/`releaseMoves` (`line-stock.ts`, rule A), so an undeclared Cancel whose step had a Reopen kept its hold, and a declined Cancel request released when Reopen led to a take step (APPROVAL-COMPOSES-1 follow-up iii; ruling 2 withdrawn for want of a stored fact).
- **Missing.** A stored, owner-declared meaning; a way to declare it on an existing move; a `heldLinesLabel` that cannot throw (it parsed every binding; the catalog hid the whole form on a throw).
- **Slice.** `meaning: 'cancels'` (enum `TRANSITION_MEANINGS`, one value; absent stays absent, so every release keeps its bytes). Set by the owner only: `cancels: true` on `declareLifecycle`/`extendLifecycle` transitions; for an existing move, the existing kind `extendLifecycle` widened with `meanings: [{action, cancels}]` (alone in its change). Effects: apply adds every cancelling move to a hold's releases and re-derives the hold facts (`apply/move-meaning.ts`); compile refuses a hold that leaves one out (`lineStock.cancelKeepsHold`); `lineStockDeclineMoves` never lists a cancelling move; a cancelling move cannot hold.
- **Follow-ups (not built).** Effect 2 list below; more kinds (pause, completes); re-declaring a hold binding after adding moves (APPROVAL-COMPOSES-1 i) stays open: the meaning path re-derives only the hold facts.

## What it does to records in flight (the narrow re-declaration path)
A record that holds stock now keeps it until its next move (the release runs on the move, never retroactively); a record already in the cancelled step keeps what it holds until it moves on. A pending request for the move, once declined, no longer releases. Taking the kind back keeps the move as a declared release. If the re-derived hold breaks rule B(i) (a way into a take step with nothing held) the change is refused with the hold's plain sentence and nothing changes. Proven on PostgreSQL (JOB MK-2).

## Customize and the AI drafter
- "States and actions" rows: a box "This move cancels the record" with the one-sentence explanation (`MOVE_KIND_SENTENCES.cancels`). New form "What <record> moves mean" (one box per existing move, ticked when declared). A label reading like a cancellation (Cancel, Void, Withdraw, Abandon; `looksLikeCancellation`) shows a suggestion on the form and the review card; nothing ticks it. The review card says what each changed move now means and which hold release it adds.
- The AI drafter proposes the same `extendLifecycle` member (guidance updated; no new exception). Parity row `screen declareMoveKinds`: measured, same bytes.
- Hold form: a cancelling move's release box is shown ticked and fixed, and it is not offered as a hold.

## Hold card, sentence by sentence (`lineStockHoldSentence`)
Removed "the record keeps its stock through any move not named here, even one that cancels it" (false for a marked move) and "No other move holds or releases it" without the approval exception (false: the approved move re-holds). Added: the cancelling moves among the releases and that they release even with a way back; put-back re-holds only at a step held on every way in, at most what the open lines need; a decline releases only for a move on toward a take step while waiting before the approval. Each checked against `line-stock-hold.ts` (`roleOf`, place, `planLineStockPutBackHold`, `releaseLineStockHoldsOnDecline`, `declinePending`).

## Effect 2 — other places that guess or ignore cancellation (listed, not built)
- Bookings `customization/src/booking-states.ts:438-439`: a booking "stays booked" when the owner moves on, even when cancelled. Recommend: a cancelling move cancels the owner's open bookings (or the sentence says it does not). `:120-123` offers states entered only by cancelling moves as "may be booked in": drop them. `booking-slot-tasks-draft.ts:155`: Hold/Confirm offered in every owner state: default out of cancelled states.
- Linked moves `customization/src/linked-step.ts:166-178`, `canonical-model/src/linked-step.ts:259`, `compiler/src/linked-step-admission.ts:78-88`: a Cancel can trigger a forward step on the linked record. Recommend: refuse a cancelling trigger unless its target move also cancels. `customization/src/linked-document-draft.ts:699-704` (guess): drafts a Cancel move recognised only by label and a `blocked` role; recommend it carries `meaning: 'cancels'`.
- Billing sources `postgres-provider/src/billing-quote.ts:577`, `billing-generate.ts:388`: cycles stay due after the billed record is cancelled (nothing reads its lifecycle). Recommend: a cancelling move ends due cycles at that moment and withdraws open drafts (as `billing-charge-set.ts:236` withdraw).
- Waiting tasks `customization/src/guard-move.ts:295-300`: a guard binds every move into its state, so a Cancel can be made to wait for another record. Recommend: never guard a cancelling move. `postgres-provider/src/workflow-consumer.ts:126-129`: triggers match states only; recommend a trigger may match or exclude cancelling moves.

## Existing tests changed (none weakened)
`approval-composes.test.ts`: four card assertions now match the corrected sentences (same facts: lists, approval exception, re-hold condition). `ai-builder-parity.test.ts`: one measured row added. Controls `approval-composes-rule-a-declared-only` and `-decline-toward-take` re-pointed at the moved text with the same mutants, both red again (below).

## Gates (lane, code head `89f403292`)
Node 22.23.5 (sandbox; the pin 22.22.2 not installed). Typecheck (5120 MB) clean; ESLint and Prettier clean on touched files; `regen-shared --check` clean; `check-language-coverage`: this packet's two kinds covered (decision file); it still fails on seven `lineStock.host.*` kinds that already fail at `b56548171` (verified on a base worktree; not this packet's).
Unit: `move-kind` 12/12; `approval-composes` + `line-stock-hold` 27/27; `approval-composes` + `customize-forms` 54/54; `ai-builder-parity` 20/20 (77 variations, measured 13); twelve neighbouring files 268/268 (line-stock-customize, handyman, x30, customize-screen, linked-step, customization, normalization, language ledger and credit, ai-draft, regen-shared, apply-split-digests).
PostgreSQL (sandbox, fake-docker): `test/postgres/move-kind.test.ts` 6/6 at `0b1288de9` (5 cases, 312 s). Not run here: `approval-composes`, `line-stock-hold`, `line-stock-hold-window` PostgreSQL files (no runtime change).
Expected-red (official runner, local, at `89f403292`): all 5 entries (4 unit, 1 PostgreSQL whose green run was 6/6 again) of `MOVE-KIND-1.expected-red.json` red and restored, plus the 2 re-pointed APPROVAL-COMPOSES-1 entries; `validate` OK (3934 entries, 342 manifests).

## Controls (`test/evidence/MOVE-KIND-1.expected-red.json`)
`move-kind-cancel-keeps-hold-apply`, `-compile` and (PostgreSQL) `move-kind-stored-meaning-ignored`: a cancelling move that keeps its hold. `move-kind-declined-cancel-releases`: a declined cancel request that releases. `move-kind-label-guess`: an undeclared move treated as cancelling because of its label.

## Test it yourself
1. `node --import tsx --test test/unit/move-kind.test.ts` (12 cases, about a minute).
2. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/move-kind.test.ts` (about 5 minutes).
3. In Customize: build a record with Submit, Start (needs approval), Withdraw (needs approval) into Withdrawn, Revive back to the working step; hold stock at Submit and Revive. Open "What Repair order moves mean": Withdraw carries a suggestion, unticked. Tick it and review: the card says Withdraw now releases the held stock. Afterwards a declined Withdraw keeps the stock; an approved Withdraw frees it.

## Decisions (one line each)
- Field name `meaning` (enum), not `kind`, which is the node discriminator; more meanings join the enum.
- Existing moves are declared through `extendLifecycle.meanings` (widened kind), alone in its change, not a new change kind.
- A cancelling move joins the stored `releaseMoves` (a declared fact, not a shape guess), so the runtime and reader rung are unchanged.
- Taking the kind back does not remove the release it added; the card says so.
- Suggestions come from a word list shown to the owner only; nothing stores it.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"MOVE-KIND-1","base":"b5654817119d7f6918093755d9d356b2c0625b41","head":"89f403292802905d00f2dcf7b6f7e628f0d39d54","changedPaths":["apps/web/src/customize-screen.ts","docs/execution/packets/MOVE-KIND-1.md","package.json","packages/canonical-model/src/index.ts","packages/canonical-model/src/line-stock.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply/lifecycle.ts","packages/customization/src/apply/line-stock.ts","packages/customization/src/apply/move-meaning.ts","packages/customization/src/index.ts","packages/customization/src/line-stock-draft.ts","packages/customization/src/move-kind.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","test/architecture/repository-hygiene.test.ts","test/evidence/APPROVAL-COMPOSES-1.expected-red.json","test/evidence/MOVE-KIND-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/MOVE-KIND-1.json","test/helpers/reachability-producers.ts","test/postgres/move-kind.test.ts","test/unit/ai-builder-parity.test.ts","test/unit/approval-composes.test.ts","test/unit/move-kind.test.ts"],"symbols":[{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockCancellingMoves"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockDeclineMoves"},{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockDeclarationProblem"},{"path":"packages/customization/src/apply/move-meaning.ts","name":"rederiveHoldsForMeanings"},{"path":"packages/customization/src/apply/move-meaning.ts","name":"releasesWithCancels"},{"path":"packages/customization/src/apply/lifecycle.ts","name":"extendLifecycle"},{"path":"packages/customization/src/apply/line-stock.ts","name":"heldLinesLabel"},{"path":"packages/customization/src/line-stock-draft.ts","name":"lineStockHoldSentence"},{"path":"packages/customization/src/move-kind.ts","name":"moveKindTargets"}]}
```
