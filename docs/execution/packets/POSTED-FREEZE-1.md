# POSTED-FREEZE-1 — once issued or posted, no value it was computed from changes, on any route

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50626026152
Branch `packet/POSTED-FREEZE-1` from `packet/CALCULATIONS-JOINT-1` at `a4c0c7efd`; merged `claude/batch-246b` (f835d1172) and `packet/UI-GAPS-1` (3ec8de4c9). Critical: money. No migration, no permission or grant change. MRI = `module-runtime-interpreter.ts`, PA = `posted-amounts.ts`.

## Today, missing, slice

- Before: MRI froze stored FORMULAS only. Proved red on the base (PostgreSQL): an issued invoice line took its own move with Amount 900, and a calculation on a move did the same; total, balance and journal kept 1,000. Door 2 (approved line change while Open) was already closed at draft; kept as a test.
- Slice: one derivation (`frozenValueIds`, PA) and one check (`refuseFrozenValueWrite`, MRI, inside `prepareMutationOnClient` after a calculation's values and the record's own guard), every route. `MODULE_POSTED_VALUE_FROZEN`: "“Amount” was issued and cannot change. To correct it, void it and issue it again, or issue a credit." (posted: "post a reversing document and enter it again").

## Review items -> what changed (fix round)

- R1 (blocking): the seeds are no longer a hand list. `postingFieldReferences` walks every ID a parsed open-item or document-posting binding holds; `POSTING_REFERENCE_CLASS` names each key frozen, free (state the cores move; carry-in due date and legacy gross, never posted) or structural (types, operations, states, roles, sequences); an unclassified key counts as frozen. So the line's account role, recognition start/end/periods, credits link, stock flag, stock item/quantity/receipt link, cost-object links and the line link are frozen. Unit: each seed frozen; a schema walk over both bindings fails on any unclassified key. PostgreSQL: a "Service invoice" whose lines choose their account and recognize over time; after issue, a line move setting a new Posting role, and one setting a new Recognize until, are each refused by label; line, journal and recognition schedule unchanged.
- M1: on an issued/posted record a calculation's new value for a frozen field is dropped (the issued value stands) unless the write changes one of that calculation's inputs (`keepIssuedCalculatedValues`, MRI, in `applyLogicBlocksToWrite`). PostgreSQL: the charge calculation is revised after issue; a line move carrying only the Item goes through and Amount stays 20; a recount carrying the Quantity is refused by “Quantity”.
- L1: the label comes from the pinned definition's fields and links (`fieldLabels`), any record type; never "This value". The PostgreSQL case checks the label sentence on a type with no calculation.
- L2: frozen set cached per parsed release catalog and definition digest; the definition parse is memoized per digest; a type that is neither posted nor a posted document's line skips the set (`applicableRules`). PostgreSQL: a second refusal on the same release computes nothing (`frozenValueComputations`).
- Ruling 4: `plain-refusals.ts` turns `ModuleRuntimeInterpreterError` `MODULE_POSTED_VALUE_FROZEN` into its sentence; page test in `surface-data-binding` (and another interpreter refusal in words stays hidden).
- F1 (ruling 6, accepted): a totals refresh may move a calculated header value although a person's own edit of that header needs approval or is locked in that state; no person's value is involved, validations, invariants, the period lock and the freeze still run. A released purchase order is NOT an issued document: `amendOrderedQuantity` stays as it is.
- M2 (ruling 7): not buildable through Customize today: lines are one level deep (`customization/src/apply/line-table.ts:57-69`) and a stored total over an open-item document's lines is refused at bind (PostgreSQL `pieceNote` case). Follow-up only.
- Merge (ruling 8): batch-246b and UI-GAPS-1 merged (conflicts only in test lists, regenerated). UI-GAPS-1 had drifted REVERSE-1 `reverse-needs-review-words` (its line became `plainSentence`); re-pointed at that line, same claim, same kill. All controls re-run on the final code (below).
- L3 items: unchanged and loud or closed by older guards, as the review says (`setRelationEffect` behind the draft-only header; a dead `relations` lookup; a filtered state freezing a line's moves; void advice on a void item).

## Twelve direct writers of record rows (outside the interpreter)

| File | Writes | Freeze |
|---|---|---|
| document-stock | header state at post | the posting core itself |
| fulfillment-lifecycle | reservation/order state, reservation balance | core state; feeds no billed amount |
| fulfillment-projections | reservation balance, shipped (rebuild) | projection only |
| goods-receipt | received-quantity projection | projection; money through a link refused (LT) |
| inventory-posting-service | posting states, count links, movements | posting core, revision and from-state checked |
| line-stock-draft | slip moves before posting, new slips | drafts only |
| line-stock-hold | hold rows of the supplied reservation table (place, release, relieve); host and line rows only locked and read | not an issued or posted document; a hold feeds no billed or posted amount |
| open-item-capability-executor | issue figures, applied, balance, state; supplied drafts | issuing core; `withdrawLines` relies on 0159 refusing an issued line |
| purchasing-order-lifecycle | order state, ordered quantity of a released order | not issued (ruling 6) |
| received-quantity-projection | received quantity (rebuild) | projection only |
| settlement-capability-executor | post figures, paid, credited, balance | settlement core, from-state checked |
| stock-count-route | count state and line figures before posting | drafts only |

## Gates (lane, Node 22.23.5; the repo pins 22.22.2, no digest test touched)

- Typecheck clean (`NODE_OPTIONS=--max-old-space-size=5120`); eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` 4354 entries in 383 manifests live.
- Unit: `posted-freeze` 6/6; `logic-block-use` 8, `universal-calculations-2` 26, `calculations-joint` 7, `logic-block-review-fixes` 13, `line-pricing` 9, `open-item-customize` 13, `logic-block` 12, `customization-ai-draft` 17, `x30-approval-block` 7, `ui-gaps-1` 4 (all green). Integration `surface-data-binding` 169/169 (the page control's restored run). `test-reachability` + `test-lock-observability` 41/43: lock cases 8 and 20 fail identically with these changes stashed (root sandbox).
- PostgreSQL (sandbox, fake-docker), on the final code: `posted-freeze` 1/1 (581 s); `line-pricing-posting` 2/2, `calculations-joint-posted` 1/1, `calculations-joint-lanes` 5/5, `linked-step-move-controls` 4/4, `logic-block-move` 1/1, `logic-block-formula` 1/1, `universal-calculations-2-posted` 8/8 (alone; also its control's restored run), `ledger-document-post` green (REVERSE-1 control's restored run).

## Controls (`test/evidence/POSTED-FREEZE-1.expected-red.json`, 15; all run red and restored on the final code)

Run red and restored on the final code (each its own mutated and restored run): PostgreSQL `freeze-line-move-amount`, `freeze-approved-line-change`, `freeze-calculation-inputs`, `freeze-unbilled-value-editable`, `freeze-refresh-skips-header-approval`; new `freeze-line-account-role` (R1 role, 2 kills: unit + PostgreSQL), `freeze-line-recognition-end` (R1 dates, 2 kills; with it the end-date move SUCCEEDED, so the door was open), `freeze-revised-calculation-keeps-issued` (M1), `freeze-refusal-names-label` (L1), `freeze-cache-per-version` (L2). Unit `freeze-totals-refresh-lines`, `freeze-formula-operands` (2 kills), `freeze-no-state-input`, new `freeze-reference-classified` (an unclassified key). Page: new `freeze-refusal-reaches-page`. Also re-run: UNIVERSAL-CALCULATIONS-2 `open-item-rule-reads-compiled-item` (5 kills; a first run beside three other PostgreSQL runs had a red restored run, the file is 8/8 alone and the re-run passed) and REVERSE-1 `reverse-needs-review-words` (re-pointed). Honest limit, unchanged: `freeze-calculation-inputs` reds on which field is named; M1's touched-input half is held by that same input freeze, so it has no separate control.

## Test it yourself (about ten minutes)

1. In Customize, make an invoice (an open item) whose lines choose their account and are recognized over time. Give its lines a move whose approval asks for the line's "Posting role", another for "Recognize until", then take the approvals off.
2. Add a line (Revenue, 1 Jan to 31 Mar, 900) and issue the invoice.
3. Press each move with a new value: each is refused, naming “Posting role” or “Recognize until”, and saying to void and reissue or credit. The journal and the recognition schedule are unchanged.
4. Revise a calculation that sets a line amount, then press a line move that changes only a note: accepted, the amount is the issued one.

## Not verified / open

- No full CI, no hosted run (none dispatched). Not run: every other PostgreSQL file, preflight, browser tests. `test-lock-observability` cases 8 and 20 fail identically without these changes (the sandbox runs as root).
- posted-freeze now runs in its own shard `postgres-170` (581 s in the sandbox; estimate 300 s on CI, postgres-102 would have passed its 480 s budget). Shard number provisional (BATCH-248B: 153 had three claimants, moved to 170).
- Follow-ups: M2 if Customize ever allows lines of lines; billing sources not frozen by a state; `withdrawLines` could check the draft state itself.

## Record claim (fix round: after the two merges, to the final code head; the record commit follows it)

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "POSTED-FREEZE-1", "base": "f84d889e6458b50532e4ceb99be49038d5e6bb1d", "head": "aec5b37be5dc59e3da3ed9b57b430fade33171fe", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/plain-refusals.ts", "package.json", "packages/canonical-model/src/posted-amounts.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "scripts/run-matrix.sh", "test/architecture/test-lock-observability.test.ts", "test/evidence/POSTED-FREEZE-1.expected-red.json", "test/evidence/REVERSE-1.expected-red.json", "test/helpers/posted-freeze-fixture.ts", "test/helpers/reachability-producers.ts", "test/integration/surface-data-binding.test.ts", "test/postgres/posted-freeze.test.ts", "test/unit/posted-freeze.test.ts"], "symbols": [{"path": "packages/canonical-model/src/posted-amounts.ts", "name": "postingFieldReferences"}, {"path": "packages/canonical-model/src/posted-amounts.ts", "name": "POSTING_REFERENCE_CLASS"}, {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "keepIssuedCalculatedValues"}, {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "frozenFieldLabel"}]}
```
