# BATCH-273 — three accepted pieces and a small clean-up joined, their repairs, and their crossings with batches 271 and 272

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51888075373
Branch `packet/BATCH-273` from `packet/BATCH-271` `081c3616a`; since 25 December its base is `packet/BATCH-272` (271 and 272 as one pull request), with `origin/main` `96d3ec037`. Integrator lane: no new feature. **Join review: ACCEPT at `6d108786d`** (`origin/claude/review-BATCH-273`); what came after it is listed below.

## Pieces
| Piece | Joined at | Migration, reader | For the owner |
|---|---|---|---|
| TAKEN-LINE-1 | `a6a4d32ac` (BUILT) | none | A line whose parts are out keeps asking for them until they are back. A part added to an open job is held at once, and before Close you decide what happens to parts that are still on order. |
| MONEY-ASKS-1 | `99b50d92e` (ACCEPT `b811eac8e`; record finished here) | 0323, operation reader 234 | Before you hold a deposit, the review says how much the work bills. Void asks why, and whether the work is billed again. |
| PAPERS-LINKED-1 | `4b9bcf4d1` (ACCEPT; record finished here) | 0324, surface reader 235 | A contract prints the sections of a job, their parts and the total, so nobody types them again. The signed move waits when something printed has changed. |

SCAN-CLEAN-1 (`76daaa135`, BUILT, ACCEPT) joined last: no migration, no reader. For the owner: nothing looks different. A very long number typed or sent on purpose cannot slow the server down any more; the same trim now serves a typed price too (`enteredDecimal`, with its unit test).

## The three repairs of the notes, each red first
1. **While a declined approval waits, nothing that arrives is held** (`applyPutBackHold`, `line-stock-hold.ts`). Red: 2 straps ordered for the job arrived and were held, and the approved Start then held no bolts. Now nothing is held, no other job is given the job's own goods, and Start holds 2 and 3. A put-back cannot come in between: its return is confirmed or discarded before the record can go back to the step that asks. The case says so.
2. **"Bill it again" asks for later shares, as Void does** (`open-item-voids.ts`, in the same transaction, after the customer's lock). Red: 40 % of 1,000.00 waived, 600.00 issued after it, and the 40 % was freed. Now it is refused and names the bill that is voided first.
3. **What a button made or billed is refused for a paper at the draft**, also inside a worked-out total (`linked-paper.ts`). Unit test, no control (owner's ruling: outside the five areas).

After the review: a direct delivery whose bill is void and "not to be billed again" said "Void that invoice first", which was done already. It says "Bill it again" first now, as the other guards do (`direct-delivery.ts`); that way out works. Test in `batch-273-direct`. GitHub found one more fault, of TAKEN-LINE-1: saving a line asked which holds it has also in a company whose lines hold no stock, and the save failed; it asks only where lines hold (`dc4791a33`, a review of its own: ACCEPT). `put-back-rollback-later` lowers an old line by SQL, since a person is now refused.

## Binding notes, and how each stands
- **Order when a line is saved:** its own hold is settled, then the line holds what it still needs, then the rest goes to the line that waits longest. Found at the join: lines that one change writes were settled one after the other in the order of their IDs, so chance decided whether a freed part served the same job or the next one. They settle together now: the record's own lines first. One control.
- **DROP-SHIP-1:** `direct` stands in `line-stock-out.ts`, `holdSavedLine` and `held-in-part.ts`. A direct line holds 0. The words at Close and Cancel and of the refusal are its own: after Close it can still be received, after Cancel it cannot. An order line with a confirmed delivery is not offered for removal.
- **BILLED-STANDS-1:** both warnings before a move and both helpers stay; the check of later shares runs for both answers of Void. A waived bill holds no job, and a waived later share does not hold an earlier one.
- **`staff_member_closed_part`:** 0316's text plus the two paper rows, now in 0324; six controls point there. `customerDisclosePermission` stays in `serving-gateways.ts`.
- **MONEY-ASKS-1's SQL:** no migration of 271 or 272 restates its two functions, so its texts are the last ones.
- **General rule** (a compile check that becomes stricter about something live): none of the three does. TAKEN-LINE-1 has no compile check; MONEY-ASKS-1's change kind and PAPERS-LINKED-1's two blocks are new.

## Joined tests (new files)
| File | What it shows |
|---|---|
| `batch-273-declined` | repair 1; the put-back that waits |
| `batch-273-waiting` | 5 to 3 passes 2 on, once; one number lowers line 1 and raises line 2, in both orders of writing; two jobs lowered at one moment pass to each other |
| `batch-273-direct` | a direct line added to an open job; what was delivered keeps its line; pick list 2 here and 3 short; the plan counts 5 once |
| `batch-273-let-go` | 182.00 waived and the job cancelled; shares under both answers; three sections, one waived: 3,900.00 billed, and a deposit is compared with 3,900.00 |
| `batch-273-signed` | half a section billed: open; a stage: open or refused as the paper prints it; moved, archived, cancelled: refused; made again: printed once; signing while billing: no deadlock |
| `batch-273-taxed` | tax taken back once, charged once when billed again; a deposit beside tax is not compared; income over months ends with a void that says why |
| `money-asks-let-go-parts` (changed) | its last case expected that the 40 % is freed under a standing 60 %; by the ruling it is refused, and freed after the later bill is void |

## The page budget: red with batch 272, cured there
The menu asked one question of its own on every page. FIX-272 took it into the statement that opens the page; `test/performance/page-budget.test.ts` is green on the joined tree (GitHub, run 51868171567). Measured again alone on `3f3489e8e`, with what this batch adds: home 42 / 43, order list 33 / 35, order detail 36 / 38, new order 23 / 23, stock by item 27 / 28, sales order 56 / 56, task open and review 45 / 46, confirm 275 / 302. No ceiling moved; two pages stand exactly at theirs.

## Found on the way
- `PROOF-2` still asserted eight answers that these pieces and 271 put right (MAKE 23, 24 and 32, REPAIR S3, S26, S30, S35, S38). Its tests and its list follow.
- Unit parts imported a helper of MONEY-ASKS-1 that can start a database; the lock test of the architecture suite would have been red in full CI. The design stands apart now (`money-asks-design.ts`).
- The guard of change documents (`g16-linked-reads-s2`) did not know `held-worth.ts`: it takes the sentence of the action that issued a hold, no value of the document, and figures only for who may read them all. Named, with exactly that asserted.
- Pins of customer B: since the kind "held money" stands before "step deadline", three digests moved; compared text by text, only the order differs. `line-host` lists readers 234 and 235; X9 counts four reads of an executor, as 271 does.
- "Held money is a part of the price" was not in the list of parts tried in pairs. It is now (`owed.heldPrice`): 267 orders with every other part, none refused, no order changes the result.
- With that kind the assistant's short list went over its 16,384 bytes. Four sentences are shorter, the limit stays. `still-to-come.ts` stands in the list of doors that may confirm (`link-set-later`): only the order line's own change, after the yes that named it, under the person's own rights.
- `linked-paper-signed` was red in its own words: whoever may not read a printed list is refused by the database already ("unavailable"), before the paper is asked. The case has both now: the list withheld, and one figure withheld ("shows something you may not see").

## Shards, pictures, lists
553 shards in three jobs of 185, 184 and 184 after one packing at the end. Schema picture made with `--locale=C.utf8`: it holds the two pieces' objects more and lost nothing; the overload of `attest_booking_approval` with `released uuid` stands first. The page golden changed by the script lines of PAPERS-LINKED-1 only. Customer B: her release and the approver's text did not move; the offers, the assistant's words and its schemas did, by the new choice and the two blocks. **The two last merges, the diff checked:** `83dd281cf` (BATCH-272 `95e73b031`) and `2291846c3` (`dfd03f473`) change seven product files, each line for line as 272 has them; `66bfb0b43` (MONEY-ASKS-1 `16b58a188`) changes no file outside `test` and `docs`. The join itself wrote no product code. `batch-272-menu` moved from shard 520 to 534.

## Controls, all for GitHub
Only `validate` ran here: 7,727 entries in 614 lists name live text. Then on GitHub, on the joined tree: 90 controls, each red as declared and restored (run 51873573734).
- **New, `BATCH-273`:** `b273-held-while-declined`, `b273-freed-before-its-own-line`, `b273-bill-again-before-later-share`.
- **Of the pieces, never run on the joined tree:** MONEY-ASKS-1 all 18; TAKEN-LINE-1 all 16; PAPERS-LINKED-1 all 19 (its lane ran them red on `4b9bcf4d1`).
- **Repaired for restated text:** CUSTOM-RESERVATION-SOURCE-1 `hold-relief-applied`, `hold-put-back-held-again`; TAKEN-LINE-1 `added-part-not-held`; APPROVAL-COMPOSES-1 `approval-composes-decline-releases`, `approval-composes-approved-holds-again`; BUILDER-VOID-FORM-1 `builder-void-form-input`.
- **Re-pointed to 0323:** BILL-TAKEN-1 (5: `taken-not-more-than-out`, `taken-returned-then-shipped-again`, `taken-billed-other-way`, `taken-credit-void-after-billing`, `taken-credits-voided-in-turn`), EVERY-LINKED-1 (5: `el-one-share-by-two-buttons`, `el-whole-beside-share`, `el-above-the-caps`, `el-two-currencies`, `el-two-customers`), MANY-MAKERS-1 `mm-line-on-two-types`. **To 0324:** MADE-PLAN-1 `mt-open-in-database`, BUDGET-CHARTS-1 `chart-closed-in-the-database`, BATCH-271 `b271-waiting-lines-open-for-staff`, BATCH-266 `batch-266-shares-closed-for-staff`, BATCH-268 `batch-268-prepared-closed-for-staff` and `batch-268-corrections-closed-for-staff`, DOCS-1 (3 `generated-pdf-*`: company-brand-source-revocation, child-set-completeness, retained-field-classification), SIGNED-MOVE-1 (5 `signed-move-*`: void-counts, any-revision, any-lines, any-company, any-slot), DOC-GRANTS-1 (2 `owner-documents-*`: listed-fields-only, links-only-when-declared), X14-CUSTOMER-LINKS-S1 `x14-field-disclosure`.

## Limits, filed by the review
- Goods that arrived while a decline waited lie free. When it ends by Cancel, a line that waits elsewhere gets them only at the next arrival; before the approved move, another job's saved line can take of them.
- A cancelled section still counts in what a deposit is compared with (2,400.00 + 1,500.00 + a cancelled 700.00 reads 4,600.00); an archived one does not. A warning only. Void and "Bill it again" on one waived bill at the same moment lock in opposite order: at worst the database ends one of the two, and one is refused anyway.
- Two arrival rows of one line that are not merged could keep more free than the line needs until the next arrival; no wrong stock figure. From TAKEN-LINE-1: a line added in an unmarked stage while others are held locks its stock late; a deadlock is possible, retried once, no wrong quantity.
- A line made by a button whose income runs over months has no test with "do not bill it again"; the months case uses a typed line, for which that answer is refused in words.

## Gates (sandbox: PostgreSQL 16, Node 22.22.2, Chromium; all run again on the final code `3f3489e8e`)
- **Types**, production build and **ESLint** whole tree 0 errors, **Prettier** on what differs from main, `regen-shared --check`, `validate` (7,724), boundaries, app release, release lineage, `git diff --check`: clean. **Database picture** (C.utf8): 324 migrations, no difference.
- **Unit** 490 files, 6,934 tests, all green; `compile-perf-combined`, `language-coverage-recursion` and `language-conformance-ledger` alone on the machine.
- **Integration** 480: 478 green, 2 skipped. **Compiler** 247: 246 green, 1 skipped. **Architecture** 455: 449 green; six need a real Docker or a user that is not root: the three "matrix pre-lock guard ..." / "matrix refuses to start when a recent planted container remains ...", "matrix lock and legacy-process waits fail busy at their bounded deadline", "the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease".
- **PostgreSQL** 34 files, 207 tests, all green on that code: `money-asks-*` (6), `batch-272-menu`, `batch-273-*` (6), `proof2-repair-*` (4), `staff-receipt-payable`, `line-host`, `line-stock-hold`, `tax-report-size`, `tax-report-rights`, `direct-delivery-money`, and every file changed after the merges or using a helper that was. Before them, 70 files and 463 tests on the trees of the join.
- **On GitHub:** the full run https://github.com/rainerp-com/2rain-greenfield/actions/runs/51888075373. `linked-paper-clicks` had looked for the browser only where the sandbox keeps it; it finds GitHub's now. **Not verified:** the real sign-in; a real model.

## Test it yourself
1. Job, line of 5 bolts with 2 in stock, open it: "2 here and held", 3 still to order. Lower the line to 3: nothing is lost; cancel another job that holds some: they go to the line that waits.
2. Bill 40 % of a job, void that invoice and say the work is not billed again. Bill the rest. On the void one press "Bill it again": it is refused and names the later invoice. Void that one, press again: the 40 % is due.
3. Customize, Document templates, Job: choose sections and their total, generate the paper, change a price of a section: the customer can no longer sign the old paper.
