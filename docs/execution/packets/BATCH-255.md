# BATCH-255 — eight finished pieces joined onto batch 254

Status: BUILT (eight pieces joined; the pull request's full run is the gate)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51199509367
Branch `packet/BATCH-255` from `origin/packet/BATCH-254` `edb78fc6e`, merged once more at `abe1ec436`, `27350d567`, `a7000a33c`, `66bd5ac12` and `1e96c8c14`. Integrator lane: no new feature. No permission, role or grant is added by any piece. Critical: migrations 0237 to 0239, money (invoicing, billing, bank accounts), what a file or the assistant may put on a form. Stops: none.

## Merges, each its own commit
1. FILL-FROM-FILE-2 `536629694`. 2. CONTRACT-DRAFT-1 `97755115c` (SIGNED-MOVE-1 `2d3f8a8b9` was already in 254). 3. MONEY-TO-BANK-1 `1a3cddc89`. 4. PRICED-SUPPLY-1 `9c40a591b`. 5. RATE-CARD-1 `c5c473640`. 6. THREE-IN-ONE-1 `2c352ce08`. Then, by "JOIN NOW" in the notes: 7. BILLING-FOLLOWUPS-1 `c645e2951`. 8. HOURS-TO-BILL-1 `ddcaf5c02`.

## Numbers
- Migrations: CONTRACT-DRAFT-1 0237, MONEY-TO-BANK-1 0238, BILLING-FOLLOWUPS-1 0239. No function is restated by two of them, nor by 0231 to 0236. 0238's `open_item_post_account_plan` was compared with the last body of that function (0153, under its later names): the picked cash account is the only difference. Both schema snapshots, generated again on 239 migrations, equal the committed files.
- Readers, one number each: LAYOUT_FILL_SURFACE_READER 147, DOCGEN_PRICED_SURFACE_READER 148, BILLING_LINE_WORDS_SURFACE_READER 149, DOCGEN_TIME_SURFACE_READER 150.
- Shards: 203 contract-draft; 221 form-fill, money-to-bank; 222 owner-clicks-bank-receipt; three-in-one: 223 distribution, 224 fleet, 225 money-in, 226 money-out, 227 rental, 228 repair, 229 together, 233 goods-back, 234 long-rates, 235 one-unit, 236 rates; 230 priced-supply; 231 rate-card, billing-weekly-fee-rolled-back; 232 owner-clicks-rate-card; 237 billing-first-week-voided; 238 billing-plan-id-reused; 239 billing-hand-over-corrected, billing-start-moved; 240 billing-advance-fee-retired, billing-rate-card-fee-rolled-back (new); 241 time-billing, three-in-one-repair-billed; 242 time-billing-invoice-type, module-storage-past-go-lives-cost. None is over the 480 s budget.

## Binding notes, answered
- **FILL-FROM-FILE-2.** Rung 147 (MENU-VISIBILITY-1 is not here). `pageFailed` still reaches `handleRequest`, beside the fill block. `taskLabel` and `renderPopupFillButton` are both kept; each upload keeps its own form-token check. `form-fill-proof.test.ts` stands once in all three lists. The three named originals occur once (`validate`).
- **CONTRACT-DRAFT-1.** Its receipt lines and DOC-GRANTS-1's stand together in `render.ts`; both sets of parity rows are kept; no shard is overfull. When the assistant fills in "Authorized representative" unasked, the person who asked now reads that, on Customize and in the assistant's answer (tests, control). The form's sentence on editing also names actions that fill in fields.
- **MONEY-TO-BANK-1.** (1) Nine controls follow 0238. (2) Bodies compared, above. (3), (4) The rebuild of `goesTo` and the counted control are kept beside OWNER-PURCHASE-2's credit account. Decided at the join: a credit note cannot go "straight to the bank" (test, control), and the page compares the answer as it does the credit account. (5) to (8) kept or regenerated. (9) Still true. (10) Rows D1 and D7 of THREE-IN-ONE-1 follow it; the unused `extra` option is gone. (11) Files: see Gates. `tio-deposit-as-income` is for GitHub.
- **PRICED-SUPPLY-1.** A refused line with long names keeps its reason: the names are shortened first (test, control). Collect's refusal of a priced invoice stands. The production build was run.
- **RATE-CARD-1.** Rung 149. Its record and test comment now say 200.00 from 20 February and 100.00 from 20 October.
- **THREE-IN-ONE-1.** The dates are in claim 5 and row A1 names who presses. `tio-return-wrong-cost` had lost its text to RETURN-PART-1's part-return cost; it is re-pointed, same meaning. The packets that turn `-one-unit` and `-distribution` red are not here.
- **BILLING-FOLLOWUPS-1.** `untilNothingIsDue` returns the typed `drafting` and `reasons`; `reviewChargeBinding` keeps `presses`, `runs` and `quantity` beside `storedIds` and `reasons`; both second `refuseChargedBefore` calls get all of them. Both generated tests are green on the join. The void sentence says to take a payment or credit off first (test); when it would pass the page's 600 characters, only what voiding does besides is left out. New PostgreSQL test: a weekly fee rolled back beside a rate card whose fourth week costs nothing. `owedThrough` skips RATE-CARD-1's extra searches (test): git had merged that without a conflict. The "stood beside" order is in its record (owed: BILLED-BESIDE-1).
- **HOURS-TO-BILL-1.** Its repair journey is taken; rung 150. The total of another draft is told only to somebody who may read its lines too (test, control). Its record says that closing a paid job is no longer clicked.

## Found at the join
- `contract-sign-browser` was red: it wrote rights the owner now holds by DOC-GRANTS-1. Batch 254 cured the same test; its version is taken.
- Six older tests still described pages from before FILL-FROM-FILE-2 (`data-fillable`, three) and MONEY-TO-BANK-1 (the choice of a cash account, three): updated, no product fault (join review). With it: a long refusal keeps a shorter warning on voiding, one long reason is said once, a person who may not read the invoice is told so, and the technician is again refused at the invoice's own address.
- Two unit files stood twice in the lists and three shards were over budget; the architecture suite found both.

## Gates
The lane (sandbox PostgreSQL 16, Node 22.22.2) did not stop; it wrote its runs down late. On the joined tree (commits between `4d2f6d9de` and `ebda71724`, so before the two Customize fixes of batch 254) 91 PostgreSQL files: every file of the eight pieces, the nine three-in-one journeys, bank, open items, billing, price forms and time. All green at the end; `three-in-one-distribution` was red on TAKE-QUANTITY-1's wording and is cured, `owner-clicks-repair` passed the 20 s limit once under load and is green on `c5f85bb9f`, `migrations` is 10/10 on a C.UTF-8 cluster. Unit folder 3731 of 3732 (the button list, cured). On `c5f85bb9f`: architecture 403 of 409 (the six need real Docker or a user that is not root), integration, compiler and agent 917 pass, 2 fail (compile time budgets; one of them also alone on this machine, both green on GitHub). The browser suites could not start here (another Chromium build); GitHub ran them. The orchestrator merged `a7000a33c` and ran the production build, `regen-shared --check`, repository-hygiene, test-reachability and `customize-open`. Full run 51199509367 on `c5f85bb9f`: 278 jobs green. After it only records, five control entries and three test files of batch 254 changed (documents dated by the company's day; a pattern CodeQL named); the pull request's last run covers them.
**Red every evening, found after that run:** `time-billing` and `time-billing-invoice-type` dated an invoice by the UTC day, so between 18:00 and midnight in Edmonton issuing was refused (`openItemPost.forwardDate`). Now the company's day, as batch 254 did in two other files; both files green at 01:10 UTC, inside that window. No product change.

## Controls for GitHub
157 new or re-pointed since batch 254: FILL-FROM-FILE-2 50, PRICED-SUPPLY-1 21, BILLING-FOLLOWUPS-1 19, CONTRACT-DRAFT-1 15, MONEY-TO-BANK-1 10, HOURS-TO-BILL-1 9, RATE-CARD-1 8, THREE-IN-ONE-1 8, BATCH-255 4 of its own, 13 older ones; one unchanged one ran with them. Run 51193747965 on `a30788930`: 152 red and restored, six not as declared. Five are corrected and red and restored here: three rate mutations also stop the join's own total test, `docgen2-line-revision-unfenced` also D15b, and `htb-time-without-the-right` is judged by its own test alone (the later ones fail only because it leaves a clock running). The four changed by the join review are red and restored in 51199256279. **`tio-rental-billed-agreed-time` is not proven on this tree:** the journey types "two days from now" twice, and when the minute changes between them the bill is refused before the declared reason. The cure is COST-MANY-1's, joined in batch 256, where it is red for its reason (51186764115).

## Not verified
The tree after `c5f85bb9f` as a whole: its full run is the gate. No person has clicked the join.

## For the owner, two sentences each
- **Fill from file.** A form can be filled from a PDF, picture or spreadsheet; you check the marked values and save. No deployment shows the button until you choose the AI provider and the scanner.
- **Contracts.** You can design a document the customer signs together with the record it belongs to. The customer reads only the fields you chose, on the document and on the receipt.
- **Money to the bank.** You pick which payments you took to the bank, and which bank account a payment uses. A way of paying can go straight to the bank.
- **Discounts on invoices.** The Bill button carries prices and discounts onto the invoice and takes a discount once. A line whose amount would differ by a cent is refused by name.
- **Hour, day, week and month prices.** One price rule holds them all, and the invoice line says which were used and why. It is not always the cheapest: months count from the agreed start.
- **Three businesses in one company.** Sale, repair and rental are proven together, clicked, with books that agree. The record lists what is still missing.
- **Price rules that change.** After a rule is replaced or taken back, no day is billed twice, and other charges go on. When it cannot be sure, it names the old charge and how to take it back.
- **Hours to the invoice.** Clocked time becomes invoice lines at a selling rate you set, once. Pay rates are never used or shown.

## Questions waiting for the owner
Weekly-only prices cut at the month's edge; which way half a cent goes; tax on a discount.

## Test it yourself
1. Customize, "New customer receipt": choose "Goes straight to the bank account", publish, issue a payment of 15: the trial balance shows Bank 15.00.
2. On a job with clocked time press Bill time: the draft invoice says who, how long and the rate. Press again: "No new time to bill".
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/billing-rate-card-fee-rolled-back.test.ts` (five minutes).
