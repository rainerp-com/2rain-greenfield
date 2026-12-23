# RETURN-PART-2 — A person puts back part of a slip, says whether it is sent again, and sets damaged goods aside

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Base `packet/BATCH-254` a7000a33c. Slice 3 of design RETURN-PART-1. Critical: two migrations and the posting kernel. Provisional: migrations `0237_document_stock_return_place`, `0238_part_return_rollback`, reader rung 147, shards 221 to 228.

## Review round 1 (REVISE 77dd066f9): both defects were right, reproduced on PostgreSQL first
1. **"No" closed goods the order did not owe.** All five paths of `put-back-owed` were red. Now the return's own line stores "Not sent again": at confirm, under the record's lock, only what the order still owed after the return (`closeReturnedLines`); a line lowered later gives up what it had closed beyond what it still orders (`settleEditedLine`), another item starts afresh, a removed and restored line keeps it. Page, slip, Take, demand, hold and shipped figure read that one number.

| steps (ordered/taken/back/closed/owed) | before | now |
|---|---|---|
| ship 7, order to 5, 2 back No, to 6, to 7 | owed 0, 0, 0 | 5/7/2/0/0, 6/7/2/0/1, 7/7/2/0/2; Take prepares 2 |
| ship 7, 2 back No, to 5, to 6, to 7 | owed 0, 0, 0 | 7/7/2/2/0, 5/7/2/0/0, then 1 and 2 |

2. **Rollback read a part return as the whole slip.** Recorded on the old code: 7 taken, 2 back, rollback went through, the order then read taken 7, put back 7, owed 7. Refused now at the check, on the Customize page (the sentence stands instead of the button) and inside the pointer write (0238, trigger `part_returns_kept`), also when the return is confirmed between check and switch. Before any such return it works; a later unrelated change still rolls back and keeps the setting.
3. After "No" the review and the order page say that "Bill lines" still bills each line as ordered. Billing is unchanged (BILL-TAKEN-1).
4. Small: the form says when the places could not be read.

## Start
- **Exists:** the kernel for a part return (`documentStock/v7`, RETURN-PART-1), which no design could use; Take with a box per line and the order's table (TAKE-QUANTITY-1); "Add to" an existing type (BUILDER-EXISTING-1); a location's inventory status, which already keeps stock out of "available".
- **Missing:** a button; an order that stops owing what came back for good (THREE-IN-ONE-1, D4); a second place, which the database refused.
- **Slice:** one optional setting on the existing change "Lines take stock" (`partReturns`). No new change kind, permission, grant, role, table or AI exception.
- **Left:** see Follow-ups. A supplier return of billed goods was not touched (reserved).

## Claims
1. "Put back" on a slip shows a box per line, filled with what is still out. Zero or an empty box leaves the line out. More than is out, all zero, a line of another slip or too many decimals is refused in words, on the page and again under the locks; nothing is shortened.
2. It asks "Send them again?" and nothing is guessed: no answer is refused. "No" closes what the return left owed, when it is confirmed, and nothing the order did not owe. The ordered quantity never changes; the order shows "Not sent again" beside Ordered, Taken, Put back and Still owed. Planning demand, the next Take, the hold and the line's shipped figure use the same answer.
3. Goods in bad condition go to a place the person picks from the company's own places whose inventory status is not Usable. A usable place is refused when drafted, reviewed and posted. Their stock is on hand, not available, and never held for the order.
4. A part comes back at the cost it went out at; another place changes no cent. The database accepts another place only when the design offers one and the confirmed return names it for that line.
5. The slip's page shows taken, back and still out. After a return of billed goods the order names the billed lines and says nothing was credited, when the person may read that bill type; designs with part returns also say it in general, older designs keep their words. The review before confirming says place, owed or not, and "nothing is credited".
6. A published design changes only by its owner's own change: "Add to <type>", box "Part of a slip can come back", through review and approval. What came back whole stays back; what is still out can then come back in part. New types: a box on "New record with lines" (ticked when the form opens) and on "Lines take stock". The assistant drafts all three.

## Owner may change
- "Send them again?" is asked once per return, not per line; the place too. Two answers need two returns. The stored place is per line, so a later form can ask per line.
- The starter still installs whole returns; its owner adds the box. Switching it changes every starter journey.

## Found on the way, not fixed (needs a ruling)
**A link to a shared record (Location, Item, Party) added later to a type in use can fail at go-live** with a foreign key error: `addForeignKey` checks existing rows as `north_star_module_materializer`, which has no read policy on tables without a company (`module-storage-materializer.ts`, `ensureMaterializerSelectPolicy` is only called for company tables). Seen here with "Put in" on the return itself; the release check's own probe rows are enough to trigger it. The fix is a new read policy for that database role, which this brief forbids. This packet avoids it: the place is on the new line table.

## Controls (`test/evidence/RETURN-PART-2.expected-red.json`, 10)
Round 1: @@CONTROLS@@
Before the round, all red and restored: `put-back-over-out` (more back than out), `design-upgraded-by-itself`, `order-quietly-closed`, `put-back-unanswered`, `damaged-offered-for-sale`, `set-aside-never-held`, `return-place-unconfirmed`.
Older controls that follow their line, none dropped: `return-part-over-issued`, `return-part-race`, `return-part-slip-line` and `x9-valued-unique` now point at 0237, and ran red and restored; so did `stock-back-posted`, `stock-back-action`, `typed-quantity-sent` and `b253-typed-quantity-reaches-the-slip`, whose code I touched. `lsk-c2-returns-not-subtracted` was a survivor since RETURN-PART-1 (a second guard hid it); the second guard is gone and it is red again.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- Typecheck, eslint and prettier over every changed file, `regen-shared --check`, boundaries, `check:app-release`, expected-red validate (5183 entries): clean. Unit, contract and compiler files on this topic: 159 files, 2494 pass, 0 fail.
- Production build (`tsconfig.build.json`, gate added to the round 19:57Z): exit 0.
- New PostgreSQL files, each alone: `put-back-part` 6/6 (155 s), `put-back-upgrade` 4/4 (167 s), `owner-clicks-put-back` 1/1 (140 s), `staff-part-returns` 1/1 (172 s), `staff-part-returns-new` 1/1 (122 s).
- Older PostgreSQL files on the merged code: document-stock-part-return 10, -issue 13, -valued 3, line-stock 14, -offer 4, -hold-window 11, take-quantity 9, entered-units-posting 2, staff-stock-planning 1 + 1: 0 fail. Before the last merge and the page-words fix: part-return-rule 7, -books 10, document-stock-return 10, line-stock-part-return 4, line-stock-hold 8, reservation-live-read 1, staff-record-additions 1: 0 fail.
- Migrations 10/10, trust-substrate 3/3, 237 applied with no schema drift (C.UTF-8); the full-replay snapshot is unchanged.
- Architecture (before the last merge): 398 pass, 6 fail; all six need real Docker or a user who is not root.
- Three older expectations follow the new offer or the new insert, none loosened beyond it: `cost-object-sources-followups`, `customize-forms`, `record-creation-writers`.
- Clicked: 9 in at 30.00, 7 out, 2 back, 1 to the damaged place, 1 sent again: 4 on hand, 3 available, worth 13.34; cost of sales 16.66; books agree.

## Not verified
Hosted CI, the full matrix, and the run-token checks `check:reachability` and `check:language-coverage`. No real model was called: the assistant's draft is tested through its schema. No person has clicked it. `staff-stock-planning-part-1` takes 459 s on the plain batch tip alone and 540 s here beside unit tests; a small slowdown is not ruled out.

## Test it yourself
1. Builder: open "Add to Sales orders", tick "Part of a slip can come back", preview, save, send, approve. With stock accounting on, confirm the stock accounts for "Put back in stock" again (the page says so).
2. Locations: make "Damaged bay", press Change status, choose Damaged.
3. Ship 7, open the slip, press Put back. Type 8: "Only 7 is still out, not 8." Type 2, answer No, confirm, then confirm the return: the order reads Put back 2, Not sent again 2, Still owed 0.
4. Put back 1 more, answer Yes, choose Damaged bay: still owed 1; "Stock by item" counts it on hand and not available. Take again prepares exactly 1.
5. Automated: `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`, then `node --import tsx --test test/postgres/owner-clicks-put-back.test.ts`.

## Decisions
- A return of a part that WAITS also refuses the rollback: on the old code a draft of 2, confirmed after it, brought back all 7. The way out is said and tested: discard it. The ruling asked only for confirmed ones.
- Rolling back the change that made the whole record type stays allowed: nothing is left that reads its returns.
- "Not sent again" is stored on the return, so no order line is edited: take again by raising the order.
- One added member may travel alone in a change set (`patch.ts`), only for this box; otherwise its owner could not send it.
- Returns of one slip are numbered ("Order 1/1 return 2").

## Follow-ups and join notes
- **CREDIT-PART-1:** the place for "Credit this" is marked JOIN in `apps/web/src/line-position.ts` and in `owner-clicks-put-back.test.ts`.
- **Next slice, owed once CREDIT-PART-1 is joined** (accepted at 6e8c72aab, on no batch branch when this was written; ruling in ROUND-254): a return of billed goods offers a filled-in credit draft that posts nothing, carries the warning about earlier credits and does not promise the goods can be billed again. With it CREDIT-USED-ELSEWHERE-1: one more sentence when a typed credit was used on another invoice.
- **LOT-SERIAL-2:** one row per slip line is written in `draftPutBack`, one box per line is made in `offerPutBack`; add the number at both.
- **THREE-IN-ONE-1:** rows D4 and D5 change; `put-back-clicks.ts` repeats a few of its small steps.
- The assistant's daily tools send only the record, so it cannot prepare a part return (it is told what to answer); the same holds for typed Take quantities.
- Taking goods out of a Damaged place by naming it on an order line is still possible, as before.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "RETURN-PART-2", "base": "27350d567555710e39d2a8c49ed5223700eea213", "head": "9bcbee7a70a0a4afda3db0f2388a38dcb25314db", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts", "apps/web/src/line-position.ts", "apps/web/src/plain-refusals.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "apps/web/src/take-quantities.ts", "db/migrations/0237_document_stock_return_place.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "package.json", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/document-posting-schema.ts", "packages/canonical-model/src/document-posting.ts", "packages/canonical-model/src/item-flow.ts", "packages/canonical-model/src/line-stock.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/record-members.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/apply/line-stock.ts", "packages/customization/src/existing-record-cautions.ts", "packages/customization/src/line-stock-draft.ts", "packages/customization/src/line-stock.ts", "packages/customization/src/linked-document-draft.ts", "packages/customization/src/patch.ts", "packages/customization/src/published-posting-requirements.ts", "packages/customization/src/published-stock-access.ts", "packages/customization/src/record-additions.ts", "packages/customization/src/render.ts", "packages/postgres-provider/src/document-stock-executor.ts", "packages/postgres-provider/src/document-stock.ts", "packages/postgres-provider/src/inventory-posting-error.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/line-stock-draft.ts", "packages/postgres-provider/src/line-stock-guard.ts", "packages/postgres-provider/src/line-stock-hold.ts", "packages/postgres-provider/src/line-stock-position-read.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/reservation-line-figures.ts", "packages/postgres-provider/src/staff-field-preview.ts", "packages/runtime/src/semantic-operation-gateway.ts", "packages/runtime/src/semantic-query-gateway.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/record-creation-writers.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/RETURN-PART-1.expected-red.json", "test/evidence/RETURN-PART-2.expected-red.json", "test/evidence/X9-S3-VALUED.expected-red.json", "test/fixtures/g2/language-conformance/decisions/RETURN-PART-2.json", "test/helpers/put-back-clicks.ts", "test/helpers/reachability-producers.ts", "test/postgres/owner-clicks-put-back.test.ts", "test/postgres/put-back-part.test.ts", "test/postgres/put-back-upgrade.test.ts", "test/postgres/staff-part-returns-new.test.ts", "test/postgres/staff-part-returns.test.ts", "test/unit/cost-object-sources-followups.test.ts", "test/unit/customize-forms.test.ts", "test/unit/line-stock-part-returns.test.ts"], "symbols": [{"path": "packages/customization/src/apply/line-stock.ts", "name": "addPartReturns"}, {"path": "packages/postgres-provider/src/line-stock-draft.ts", "name": "returnedLines"}, {"path": "packages/postgres-provider/src/document-stock.ts", "name": "requireHeldBackPlace"}, {"path": "packages/postgres-provider/src/line-stock-position-read.ts", "name": "slipStockPositionRead"}, {"path": "apps/web/src/line-position.ts", "name": "slipPositionWords"}]}
```
