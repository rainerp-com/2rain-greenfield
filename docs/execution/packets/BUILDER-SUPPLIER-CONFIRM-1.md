# BUILDER-SUPPLIER-CONFIRM-1 — A supplier settlement saved by AI is confirmed in Customize and reviewed

Status: Merged at c5b80b098 (LEAD packet); integrated batch-241 verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50240439658

## Claims

- A supplier bill, payment and allocation design saved for the signed-in author through the AI channel is filled in when that author opens the Builder, previews the same values, saves by reusing the same patch, and submits. Before this packet the submit was refused (`CUSTOMIZE_CHANGE_NOT_FOUND`): the supplier screen sent no single-use confirmation.
- One helper, `submitConfirmed` in `staff-refund-draft.ts`, now issues the confirmation for both the customer refund and the supplier settlement screens. It runs only after the screen's own review-signature check passes. The `verified` map stays private, the proof is never returned, and the service consumes it on first use.
- Supplier settlement only. Field, charge, chain, receipt and document submits do not change; saving never confirms.
- A different reviewer sees the bill, payment and allocation names in the terms and approves through the existing path. The patch keeps its `conversationalAi` channel.
- Step 5: the guided (scripted) drafter is offered `supplierReadable`, the Builder's reference types filtered by the refund's live read rule: every picker query must be readable now (`readableRefundReferences` with a target list). A scripted AI save then goes through reopen, reuse and independent review.

## Refused (tests)

- Another author's AI-channel patch is not filled in. A Builder save of the identical choices reuses that patch, but the confirmed submit is refused (403).
- A stored payload whose digest matches but whose replay fails (the supplier change plus one extra field) is refused at submit.
- Changed choices cannot use the held token (409). Saving them creates a new `visualBuilder` patch.
- A policy-epoch change (a grant revoked and restored), or a release change (after activation), makes a held review token stale (409).
- A confirmation used a second time, during or after the submission, is refused.

## Controls (`test/evidence/BUILDER-SUPPLIER-CONFIRM-1.expected-red.json`, run red in lane)

- `supplier-confirm-skipped`: the supplier submit sends no confirmation, so the journey is refused.
- `supplier-confirm-reusable`: the confirmation is not consumed, so a second use is accepted.
- `supplier-confirm-other-author`: the AI-channel ownership check drops the author, so another author's patch is submitted.

## Gates (lane)

- typecheck: 0 errors. eslint and prettier are clean on every touched file.
- PostgreSQL: `staff-supplier-shared-review` 2/2, `staff-supplier-confirm-negatives` 1/1, `staff-guided-refund-review` 2/2, `staff-refund-draft` 2/2 (one was red after step 5 and is now green, see Decisions), `staff-supplier-settlement` 1/1, `staff-field-preview` 5/5.
- Unit: `customer-credit-refund` and `customer-credit-refund-parity` pass 28/28.
- `node scripts/regen-shared.mjs --check`: current. Expected-red: the 3 new controls and the 2 re-pointed ones were reproduced and restored, and all 3876 entries validate.
- Preflight (after deepening the clone): 15 of 16 steps pass. `lock-observability` fails on the base too, because its timing is flaky in this sandbox. `check-records.sh` passes.

## Test it yourself

1. Start PostgreSQL as in the lane brief, then run
   `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-supplier-shared-review.test.ts`.
   Expected result: two passes. The AI-saved supplier design is filled in, saved as "Draft already saved", shows "Sent for review", and is approved by a second person.
2. Run `test/postgres/staff-supplier-confirm-negatives.test.ts`. Expected result: one pass, covering the refusals above.
3. In the app: ask Customize's AI to "set up supplier bills and payments", open the Builder, and check that the saved design is filled in. Press Preview, then Save. The page should say "Draft already saved". Press Send for review, then have another staff member approve.

## Decisions

- `submitConfirmed` keeps the signature the brief specified. Safety comes from the service, which consumes the proof once, binds it to the actor and generation, and checks the stored bytes and the author.
- The confirmed change is the field path's `parsed.patch`, which is the same object the save writes.
- `staff-refund-draft.test.ts` used to read `selection.properties.credit`. Now that a guided turn can also list suppliers, it reads the refund variant of the selection schema instead. Its assertions are unchanged.
- The tests are split across two files (shards `postgres-102` and `postgres-104`) to stay within the 480 s shard budget.
- Two existing controls were re-pointed at moved text, with the same mutation: `BUILDER-AI-REVIEW-1#shared-review-screen-confirms` now targets `submitConfirmed`, and `BUILDER-REFUND-READS-1#refund-relevant-picker-reads` targets the default target list. Both were run red.
- No migration, permission, route, patch kind or live model call was added.

## Not verified

- The full CI matrix and a real browser run (the tests drive the signed-in HTTP transport).

## Review

Independent review: ACCEPT, low notes only. The confirmation helper is protected by convention only, and the "supplier only" check has no control. Hosted preflight [passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50236134364). Tests now run in PostgreSQL shards 111 and 112.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SUPPLIER-CONFIRM-1","base":"357561176e49d9221cf1c4949e28b3ce22f8dc66","head":"c5b80b0981f67d84a9f1ed86ea2b4bc4c8750056","changedPaths":["packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/staff-field-preview.ts","packages/postgres-provider/src/staff-refund-draft.ts","test/evidence/BUILDER-AI-REVIEW-1.expected-red.json","test/evidence/BUILDER-REFUND-READS-1.expected-red.json","test/evidence/BUILDER-SUPPLIER-CONFIRM-1.expected-red.json","test/helpers/staff-ai-writer.ts","test/postgres/staff-refund-draft.test.ts","test/postgres/staff-supplier-confirm-negatives.test.ts","test/postgres/staff-supplier-shared-review.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/staff-refund-draft.ts","name":"submitConfirmed"},{"path":"packages/postgres-provider/src/staff-field-preview.ts","name":"readableRefundReferences"}]}
```
