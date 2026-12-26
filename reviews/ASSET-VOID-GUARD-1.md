Verdict: ACCEPT
Read at b19cdbc2684f6a538599e1a0ce65a440fe37e256 (second, short read of a8643fb93..b19cdbc26). Read only with git; nothing was run.

## Second read: no blocking point
1. **Last texts, nothing lost.** Compared line by line: `fixed_asset_review` is 0206's text (its only one, also on BATCH-275) plus one line, for `put`; `fixed_asset_register` is 0206's plus one line; `fixed_asset_source_guard` is 0212's plus the guard already read, with new words. The new `fixed_asset_cost_stays` only reads and refuses, by tenant, environment and company; closed to PUBLIC and called only from the two definer functions. Grants, owner and `search_path` stay.
2. **The migration stops on the right thing only:** an asset that is not withdrawn AND whose own journal still waits for its reversal. Asset in service: it should stop too, because it could be scrapped afterwards. Withdrawn asset, or reversal already posted: goes through. The runner rolls the whole migration back, so nothing is half done.
   - **A bill voided already, with its asset disposed of (-1,200.00): may still install.** A bill has no scheduled reversal, so it is not counted. The -1,200.00 stays until a bookkeeper's journal (old F4).
3. **Supplier credit words:** true; they hold no amount and no company. The asset's number is still told only to who may read the register of the entry's company.
4. **Tests and controls loosen nothing.** `fa-wiring-scrap-review` changes only its file; its text stands exactly once in 0327. All ten controls that point at 0327 find their text once, and none that still points at 0191, 0206, 0211 or 0212 lies in one of the three restated texts. `posting-rule-mirror-guards` still asks for the whole sentence, only the new one.
5. **Locks:** unchanged. The new function takes none, and the register calls it after the source lock, so it reads fresh rows. The review took none before and takes none now.

### Filed (no round)
- The stop says "settle those sold or scrapped by hand". What that means: on the OLD version post the waiting reversal once its day has come, then correct the asset account by journal. If the day is still ahead, that database waits until then. One sentence in the record is enough; a kept database is expected to give 0.
- The same words also answer an intercompany reversal, a posting rule's reverse and a waiting reversal, where perhaps no supplier is owed. Harmless.
- Record: `@@GATES@@` is still open; "No table, grant or new function" and "only the two functions" are out of date (three restated, one new); the first item under its Filed (one more sentence) is done.
- Join, in addition to the list below: `FIXED-ASSETS-WIRING-1.expected-red.json` (tenth control entry) and `test/postgres/fixed-assets.test.ts` also name the file 0327; run `test/postgres/fixed-assets-product` for the changed review.

---
# First read, at a8643fb93 (F1, F2, F3 and F5 are answered since)
Read at a8643fb931f93de9fb77af3531aeac9a9c9b99b6, base e581dd90f (packet/BATCH-274). Read only with git; nothing was run.

## Blocking points
None. The cure is in the right place, on the newest texts, and holds in both orders of a race.

## What was checked
1. **Can the cost leave twice?** The guard is the trigger before every journal entry, so it holds whoever calls.
   - Void of a bill (built-in or company-made type; both write `openItem.void` through `open_item_post`), a carried-in bill taken back, a scheduled reversal by the worker or by hand (`reverses_entry_id`), a posting rule's reverse and both halves of an intercompany reversal all reach it. The base's list of every mirror reason (`test/unit/fixed-asset-depreciation.test.ts`) still finds no other mirror that can touch a Fixed asset account; none of the 276 packets with an 0327, nor BATCH-275, adds one.
   - Several assets of one entry: any one that is not withdrawn holds it (0327:33-42). An asset with only part of a line: cannot exist, the cost is the whole journal line (`src.amount`). Two machines on one bill may share ONE journal line and then are one asset of 1,500.00; the test covers it.
   - Disposal in a later month, or on the day of the void: no date is asked, so both are refused.
   - Void and issue again: refused at the void. A payment undone: its entry has no Fixed asset line; the bill's own entry is not touched.
   - Cost into stock (0261:275) takes Expense and Other expense only. Months of a prepaid cost (0294:25, 129) go to expense roles only. Both rows of the record are right.
2. **Refused too much?** Withdrawn, then voided: free. Withdrawn, then registered again: free (0206's partial index; the new check asks only for a waiting reversal). A void beside a disposal or a withdrawal reads committed rows and refuses; pressing again after the withdrawal works. A new journal and its reversal row are written in one transaction, so the new check at the register cannot be passed by timing.
3. **Migration.** `fixed_asset_source_guard` starts from 0212 and `fixed_asset_register` from 0206, the last texts on the base. The register's text differs by one variable and one block, nothing lost. Same owner, `search_path`, SECURITY DEFINER as before; CREATE OR REPLACE keeps the grants. Every read names tenant, environment and company. Lock order is unchanged: the void takes accounts, books, counter, then the source lock; the register takes the source lock and then waits for nothing the void holds; a disposal takes no source lock and needs none, because the asset holds the entry before and after it.
4. **Rights.** The number stands there only under the same two permissions as `fixed_asset_read`, asked for the entry's own company, also for an AI employee (0157). The worker has no person, so no number is kept in `last_error`. Tested with a right in the other company only.
5. **Tests and controls.** The three new controls are money, money, permissions: inside the five areas. By reading, each kill falls on its own assertion. The moved older controls name texts that stand once in 0327.

## Filed (no round)
- **F1, data from before the migration.** A journal with a reversal date that was put in service BEFORE 0327 and is sold or scrapped (before or after it): its reversal is now refused for ever. `ledger_scheduled_reversals` cannot be cancelled or re-dated (0154 guard), a disposal cannot be undone, and Close counts it (`ledger.closeReversalDue`, 0152), so that month could never be closed. Example: 1,200.00 typed on 10 January with reversal on 1 April, in service, scrapped 20 January: April stays open for good. New data cannot get there. No tenant exists (ADR-0066), so this is not blocking, but run this before 0327 goes onto any database that is kept; it must give 0:
  `SELECT count(*) FROM platform.fixed_assets a JOIN platform.ledger_scheduled_reversals r ON (r.tenant_id,r.environment_id,r.company_id,r.original_entry_id)=(a.tenant_id,a.environment_id,a.company_id,a.source_entry_id) WHERE a.withdrawn_at IS NULL AND r.state<>'posted';`
  Assets still in service are withdrawn first. Better: the same question as a DO block at the top of 0327 that stops aloud.
- **F2, the way out is only half said** (0327:48, `reversal-words.ts`, and the words for an asset in service). A journal entry corrects cost and loss, but never what is owed: the ledger refuses a typed journal on the payable account (`ledger.controlRoleRefused`, 0326:634). Example: bill 1,200.00, really 1,000.00, van scrapped: the bookkeeper cannot take 200.00 off 2000 by a journal. The way that works is a typed supplier credit of 200.00 against an expense account, then a journal from there to the loss account. An intercompany step is put right by a second one the other way. Proposed ending: "What you owe the supplier is lowered with a supplier credit, not on the Fixed asset account; your bookkeeper corrects the rest with a journal entry."
- **F3, one row missing in the record's table.** A TYPED supplier credit whose account is Fixed asset (allowed by `open-item-posting.ts`, payable debit), like a typed journal or a posting rule that credits that account, still lowers it beside the register: 1,200.00 scrapped, credit of 1,200.00 there, -1,200.00. It names no source entry, so this guard cannot see it, and CREDIT-LINE-ACCOUNT-1 refuses only the credit line by line. It was so before; name it as "not held".
- **F4, voided already.** A bill voided after the disposal before 0327 stays at -1,200.00 and is not repaired. One line in the record: a journal, Fixed asset debit, loss account credit.
- **F5.** The page's review of "put in service" does not know `fixedAsset.costReversalDue` (`fixed-asset-review.ts` PLAIN); by reading, the refusal comes in words only at the press.

## At the join
- **Number.** BATCH-275 holds 0327 to 0334, so this becomes the next free number. The file name also stands in: `test/unit/fixed-asset-depreciation.test.ts` (read, exception, message), nine control entries (ASSET-VOID-GUARD-1 three, INTERCOMPANY-REVERSAL-ASSET-1 three, fixed-assets-1 two, POSTING-RULES-2 one), the guarantees file, and comments in `reversal-words.ts` and `posting-rule-step.ts`.
- **Bodies.** No other packet and not BATCH-275 restates `fixed_asset_source_guard`, `fixed_asset_register`, `fixed_asset_entry_stands` or `ledger_may`: both texts go in as they are. Order against the others is free. CREDIT-LINE-ACCOUNT-1 and START-UNDO-1 only read `fixed_assets`.
- **Conflicts with BATCH-275** (merge-tree): `ci.yml` (regen-shared), `posting-kernel-guarantees.md` (keep both; this packet's is the fixed asset row), `expected-red-live-target.test.ts` (count again, do not add by hand). With CREDIT-LINE-ACCOUNT-1: `ci.yml` and the count only.
- **Keep** in `open-item-capability-executor.ts` `#post` every `catch` branch: `creditLineRefusal`, `supplierCreditRefusal`, `assetSourceRefusal`, and what LOST-UNIT-2, BILL-PRICE-1 and CREDIT-FREES-1 add.
- **Regenerate** `db/schema.snapshot.json` from the joined tree.
- **Run:** `test/postgres/asset-void-guard`, `fixed-assets`, `fixed-assets-product`, `intercompany-reversal-asset`, `posting-rule-mirror-guards`, `staff-housekeeping`, `credit-line-accounts`; unit `fixed-asset-depreciation` and `staff-housekeeping`; the nine controls above; `regen-shared --check`; the snapshot check.
