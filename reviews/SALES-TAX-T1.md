Verdict: ACCEPT
fecad92b8155d4166fa270b60bda98779189b7c2
(Round 2. The first round read 248d923b1960afb9f8415384d71856cdf82e0418; its text stands below, unchanged. The new part is at the end.)

Read against origin/main 28e63b0b0: the whole of migration 0294, all product code, the tests, the controls, the record, the brief and section 6 of the design. Read only; nothing was run. The branch tip was still 248d923b1 when I finished.

## Blocking defects
None. I found no way for this diff to store or post a wrong amount in silence, to cross a company or a customer, or to give a person more than the owner's yes. No page, route or script constructs `PostgresTaxCatalog`, so nothing below can be reached by a signed-in person today.

## What I checked, and the answer
- **Rights.** Four grant rows, all on `ledger_account_put`, the same in SQL and TypeScript. No new permission, role, ledger role or account kind. `document_tax_read` still comes with nothing. Rates, places and tax names need a membership for the whole group (`tax_may_write`, scope `tenant`); a number takes its company from the stored row. Choosing the account stays inside Put account's own grant, revision and policy checks.
- **New functions.** Ten. Each sets search_path; the two SECURITY DEFINER ones are taken from PUBLIC and given to `north_star_runtime` only; the eight internal ones are given to nobody. `tax_places` has forced row security and no grant.
- **The nine restated functions**, compared by script with their last text (0072, 0081, 0074; none was restated in between). Lost: only the "must start after the newest" refusal and, on the table, one version per day. Both are the ruling. Every other guard is there word for word.
- **Newest entered wins** on all three reading paths: compute (which preview and Issue share), list, single code. Later posting functions read the version number stored with the bill. The day is always a date handed in, never the clock, so midnight cannot move it.
- **Issued bills.** Rate and tax are stored rows. Name, place and number are frozen by row triggers while any bill or credit that is not voided carries them. Only `tax_withdraw_document` (void) frees. An assessment holds its codes and numbers FOR SHARE, so a correction waits and then sees the bill. A change of rate or account between preview and Issue changes the posting digest and refuses. A void mirrors the original ledger lines, so a later change of account does not move it.
- **Two people, stale, twice.** One lock for each customer, then the stored `seen` is compared; a used review refuses; a review made before the migration has no `seen` and refuses.
- **The two controls that are gone.** The ruling is really the reason. What they protected (an issued bill never disagrees with the list) is held by `tax2-version-before-assessed`, re-pointed with the same mutation. All 30 re-pointed controls keep `original` and `replacement`; every `original` in 0294 occurs once; no older control still points at a replaced body.
- **0072's starter rates and places.** Still there, shown by no read, applied by nothing new. A real place reaches a customer only when a proposal names its fixed ID or the installer applies the starter.
- **Company B.** `company-rule-pins.json` and the shipped release are not in the diff.

## Not blocking. 1 to 4 are worth doing in the lane or before T2 opens
1. **An ID typed in another spelling escapes the "somebody changed this" check and the history.** `tax_subject_state` and `tax_settings_read` compare IDs as text (`g.registration_id::text = lower(...)`, 0294 lines 251, 255, 574, 575), while the write casts to uuid. PostgreSQL also accepts an ID without dashes or in braces. Example: number ONE-31, `correctNumber` with the ID without dashes to ONE-13: `seen` and `state` are both `{}`, so a colleague's change in between is overwritten without a word, the receipt says `prior: {}`, and the row shows in no company's history. Needs a hand-made request by somebody who already holds the right. Fix: compare as uuid. Test: the race and the history case with such an ID.
2. **An AI employee.** `ledger_may` (0157) lets an AI employee act only within the grants of the person who asked. `tax_granted` has no such clause; until now nobody held a tax right, so it did not matter. From 0294 an AI employee with a role that holds Put account passes the SQL check for rates and numbers and could confirm its own review. The TypeScript gateway narrows it, and there is no route. Before T2: add 0157's clause to `tax_granted`, or refuse an AI employee in `tax_confirm`, with a control.
3. **Two taxes can have one name.** A second name for one tax is refused; a second tax with the same name and place is not. "Tax A" entered as `tax-a` and again as `tax-a2`, both 10 %, both in one code: 100.00 gives 20.00, and `tax.taxTwice` does not see it because it compares IDs. T2 is to make these IDs and is planned without a migration. Either a unique index on place and name now, as `tax_places` has, or T2 refuses it.
4. **"Every refusal has a sentence" (claim 8) is not true yet.** Mistakes caught only by a table CHECK come out as the raw database error, because `refusal()` translates `tax.*` only: rate 110 (`tax_rate_range`), code `gst` in small letters, a last day on or before the first (`tax_registrations_range`). Nothing is stored and it is loud. The words exist already (`tax.invalidComponent`, `tax.invalidCode`, `tax.invalidRegistration`); they are not reached. Correct the claim or map them.
5. The lock in `tax_put_place` that makes a renamed place wait for a bill being issued has no test and no control (`t1-correction-waits` covers the tax name; the test covers name and number). Without it a rename could slip past. Add the place to that test.
6. "Newest" goes by entry, also between different days. 12 % planned for 1 July, then 11 % entered from 1 February: July is 11 %, so 100.00 bears 11.00, not 12.00. The review names the version that goes out of use (`replaces`), so it is not silent, but only if T2 shows it before the yes. Make that a condition of T2.
7. Existing installations: the owner's seat takes new engine grants only when a next design is verified, and this packet moves no release. Until then the owner has no tax right, and a manager who is not the owner cannot give a role with Put account (the ceiling now contains tax rights the manager lacks). Loud, and there is no tenant yet. T2 should check it.
8. An account bound for one currency (only `ledger_map_put` can, and no page offers it) still wins over the one chosen with Put account. The read shows both rows; T2 should say which one counts.
9. The sentence for a place on a bill says "Enter a new place instead", but the tax stays with its place, so a new tax is needed too.
10. Voiding frees a rate: tested (`document-tax.test.ts`, TEST-E8), without a control; `t1-void-frees` covers names, places and numbers only.

## Controls that are not genuine
None found. `t1-tax-twice`, `t1-place-unknown` and `t1-registration-overlap` prove the sentence only (the table still refuses), and their claims say so or nearly so.

## The question to the owner in the record
Rightly asked, and rightly not built: who may change a shared rate when a right is given for one company. The code does the narrow thing.

## Join notes
Migration 0294, table count 344, CLASSIFIED 2022, shard lists in `ci.yml`, `merge-points-at.test.ts`, `db/schema.snapshot.json`. Any row that restates `ledger_apply_account_put` or a tax function must start from 0294's text.

## Not verified
Nothing was run: no test, no control, no typecheck. The record says most of its 28 controls ran before the last commits. `check:reachability` and `check:language-coverage` ran nowhere. Full CI has not run on this branch.

## Round 2: 248d923b1..fecad92b8, read only
**ACCEPT. No blocking defect.** Line numbers are those of `0294_tax_settings.sql` at fecad92b8.

### The points of round 1
1. ID spelling: **done** (67, 294, 298, 345, 628, 629). New `tax_id(text)`; `tax_subject_state` and `tax_settings_read` compare uuids; `tax_review` turns both IDs into one spelling before the state, the digest and the row are stored, so the old value is kept. Controls `t1-id-kept-in-one-spelling`, `t1-id-compared-as-an-id`, `t1-history-compares-ids`.
2. AI employee: **done** (75 to 99, clause from 87). `tax_granted` has 0157's clause: the open issuance, the asker's live grant, the company it was opened for; a shared rate needs an asker who holds the right for the whole group. It is asked again at confirm. Three controls. It still lets an AI employee confirm its own review where the asker has the right, while Put account asks a person's yes: T2 must take the yes from a person. The record's list for T2 does not say this yet.
3. One tax name in one place: **done** (63, 211, 261; `tax-words.ts` 22). Unique index `tax_components_one_name`, `tax.taxNameTaken` in `tax_put_code` and `tax_name_tax`, a sentence, a control. The same name in two places stays allowed, rightly.
4. Words: **done** (406). `tax_confirm` turns a table's CHECK refusal into `invalidCode`, `invalidComponent` or `invalidRegistration` by the table's name; anything else is raised as it was. Control `t1-table-refusals-in-words`.
5. The renamed place waits for a bill: **done** (lock 236), one kind at a time, control `t1-place-waits`.
6, 7, 8. **Done as asked:** they stand under "For T2" in the record (62 to 64). 9. The place sentence: **done** (`tax-words.ts` 30). 10. Control `t1-void-frees-the-rate`: **done.**

### Anything new that is wrong
Nothing found.
- `tax_granted` is the tenth restated function. Its only earlier text is 0072's; every clause is there and one is added. It can only narrow. `tax_id` is given to nobody. No new right, table or grant.
- `tax_compute_document`, `ledger_apply_account_put` and the version guard are not touched, so no amount moves.
- Older controls: none lost. `tax-shared-code-tenant-wide` and `tax-company-scope` are re-pointed with the same mutation. `tax-starter-never-overwrites` expected a refusal that round 1 had removed; I missed that in round 1; its new reason is a true one. `tax-registration-date-iso` reddens on "tomorrow" instead of "infinity"; the infinity case is still tested, and the table refuses it as well. All 70 controls that name this migration find their text once; none points at a replaced body.

### Joining to BATCH-269 (ba06c2b80)
It can be joined; no product change is needed. A trial merge in git, without a working tree, gives two conflicts, both in lists.
- **SQL functions restated by both: none.** Prepaid costs restates `ledger_recognition_*`, `open_item_post_scheduled_plan`, `open_item_post` and `staff_part_waits`; link days restates `contact_task` and `staff_part_waits`. This one restates ten tax and Put account functions. No control of either side points at a body the other replaces.
- **The number, by hand.** `renumber-migrations.mjs` sorts by name. With `--base origin/main` it would make this one 0295 and link days 0296, because `0294_tax_settings` sorts before `0295_link_days`. Run it with the batch as base, or rename by hand to 0296.
- **After the rename:** `file` of 70 controls in four manifests (SALES-TAX-T1, TAX-EVIDENCE-1-s1, TAX-2, ACCOUNTING-1-s1a-ii). Never by a bare "0294": PREPAID-SPREAD-1 and DEFERRED-REVENUE-1 name `0294_prepaid_costs`. The bare number also stands in comments of `ledger-refusals.ts`, `capability-engine-grants.ts`, `ledger-capability-executor.ts`, `tax-catalog.ts` (two), `expected-red-live-target.test.ts`, and in the record.
- **Conflict 1:** `.github/workflows/ci.yml`, both shard matrices: take the batch's, then pack again. `tax-settings.test.ts` says `postgres-355` (123 s) and the batch already has two files there (480 s).
- **Conflict 2:** `CLASSIFIED` in `expected-red-live-target.test.ts`: 2032 here, 2018 there, 1997 on the base. If nothing overlaps, 2053; let the count decide. Keep the line `t1-rights-no-wider`.
- **Merged by git without a conflict, look by hand:** `ledger-capability-executor.ts` (keep both: `ACCOUNT_PUT` with `taxId`, `taxUse`, `expectedTaxAccount` and five grants; `RECOGNITION_RUN` with `ends`); `merge-points-at.test.ts`, `NO_RECORD` (`tax_places` in, `ledger_recognition_runs` out); `tax-catalog.test.ts` (the batch's shard line, this packet's tests); `db/schema.snapshot.json` (make it anew on 296 migrations, do not trust the merge).
- Table count: 344. The batch adds no table. `company-rule-pins.json` moves in the batch only; take the batch's.
- Worth running on the joined tree beside this packet's own files: `prepaid-costs`, `ledger-recognition`, `open-item-taxed-posting`, `open-item-payable-posting`, `docgen-bill`, `staff-owner-seat-boundaries`, `ledger-journal-core`, `test:unit` for `merge-points-at`.

### Not verified in round 2
Nothing was run. The record says all 38 controls and the older tax ones ran red on round 2's product code; I read that, I did not see it. No full CI on this branch.
