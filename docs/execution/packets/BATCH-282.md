# BATCH-282 — between your own companies, and the ledger as a file

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/BATCH-282` from `packet/BATCH-281`. Integrator lane: no new feature. Critical: money and stock of two companies, rights, company separation.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The acts are entries of the shared catalogue behind the button block, on any record type; the reports are engines without a page. Three hand-made pages left the tree (Give numbers, Correct time, Move a line).

## Where this stands
Done; nothing is half made. Next: the join review from `58d2712b5` (`merge(BATCH-282): all pieces joined`), and BATCH-281 on main. Nobody has read yet: the reading of linked papers (point 1 and 2), the two late commits of INTERCO-STOCK-1, the speed cure (point 11).

## Pieces
| Piece | Joined, accepted at | Migration, reader | For the owner |
|---|---|---|---|
| INTERCO-REPORT-1, engine | `4e5ca7b30`, `24eee8f23` | 0380 | The figures of several of your companies can be put together, with what they owe each other taken out. There is no screen yet; it comes with the report block. |
| LEDGER-FILE-1, engine only | `f0171c9f6`, `9c7c79897` | 0381 | The whole ledger of a company can be read for a file, whole or not at all. The button for it comes with batch 283. |
| BUTTON-ACTS-1 | `106e1f7c9`, `9b66081c6` | 0382, page 272 | A company puts what the program can do behind its own buttons, in its own words. Three fixed pages are gone for it. |
| INTERCO-STOCK-1, engine | `e7264c837`, `785e40048` | 0383, 0384 | Goods go from one of your companies to another at cost with one press, in both or in neither. It can be taken back whole. |
| INTERCO-BILL-1, engine | `83d561cb7`, `3b1593fff` | 0385, operation 274 | An invoice to one of your own companies becomes its draft bill there, once. Nothing is posted or paid by itself. |

What changed in BUTTON-ACTS-1 and INTERCO-BILL-1 after their ACCEPT was read by the orchestrator (notes of 27 December). INTERCO-STOCK-1's cure of a second window (`dbc9f8feb`) and its button that is no longer proposed on every page (`088d1fc16`) came after its ACCEPT, by the orchestrator's note `7104e672a`; **the join review reads them first.**

## The notes, answered
1. **Linked papers** (`companies-together.ts`): the smaller of what invoice and bill still have open leaves receivable and payable; the rest is named with its side. 314.00 invoiced and billed: 0.00 and 0.00. A draft bill: 314.00 owed. A credit of 14.00 on one side: 14.00 left, named; on both: 0.00. A payment or credit entered but not on its paper yet counts the same, so nothing a stranger owes is taken out (join review, `openOf`). No right to the bills: "not taken out", 314.00 stands (`batch-282-linked-together`).
2. **Taken out only where it is proved:** the papers of each company must agree with its ledger, the ledger's total must be the statement's, and one account must hold it; else `books` or `accounts` is said. A day that has not come yet reads as today. **Income and cost of linked papers are NOT taken out**: both still count.
3. **Moved and invoiced is owed twice:** both reviews say so, each with its test. A move of 24.50: 24.50 on both sides, 0.00 together (`company-moves`).
4. **Speed on the joined tree:** the combined report for 2, 5 and 12 companies without entries: 80, 177 and 605 ms. Large books: as INTERCO-REPORT-1's record says.
5. **Closed parts:** 0382 is 281's last text (0372) plus BUTTON-ACTS-1's row, and the last. `closed-parts-kept` compares it with every earlier text; the two INTERCO lanes add no row.
6. **One `companies_taxed`** (0383). Reader 273 of INTERCO-BILL-1 was ROLE-SEND-1's: now 274. `press_touched` keeps 281's text; the two new tables are named with a reason.
7. **"Not known yet"** has a sentence that never claims that nothing was done (`refusal-words`).
8. **"Opens a record" on a design still being drafted:** cured; made totals were empty in the same way (`opened-fills`).
9. **ONE-SHOP-ROLE-1:** only "own result" reads neither balances nor lines (`ledger-file`).
10. **The assistant's first call** came to 16,445 bytes on the joined tree, the limit is 16,384: the first sentence of `declareOwnCompanyBills` is shorter. Batch 283 has 8 bytes left there: its new kinds need room made first.
11. **Page budget:** the joined tree read 11 more page bindings on an order's page (105, the limit is 100), looking for buttons beside lines that no page had. It asks that first now: 94, as on 281. No limit was raised.
12. **RULE ZERO's list** (`general-blocks.baseline.json`): the lines of the three pages are gone; new under `general` is the one form of every act (`step-button.ts`), whose test uses a made-up record type.

## Stayed out by RULE ZERO (LEDGER-FILE-1, at `f0171c9f6`)
The "Download" links, `/?wholeLedger`, `ledger-file.ts` (words of the file), reading a report page by page, the tests that only click those. `lf-changed-between-pages` left with its code; `lf-broken-off` holds the reader's half. An account's ledger in one read stands in the engine and joined.

## Controls for GitHub (`ics-second-window` 9 minutes here, the others under 6)
- New: `b282-linked-papers-taken-out`, `b282-unread-is-not-nothing`, `b282-books-hold-the-papers`: red and restored here.
- Red and restored here on the joined tree: the 11 `ir1-`, the 9 `lf-` of LEDGER-FILE-1, `t8-minus-stays-a-number`, and 19 that name 0382: `ba1-closed-for-staff`, `batch-266-shares-closed-for-staff`, `batch-268-prepared-closed-for-staff`, `batch-268-corrections-closed-for-staff`, `b271-waiting-lines-open-for-staff`, `bill-price-closed-for-staff`, `chart-closed-in-the-database`, `fod-links-closed-in-sign-in`, `fat-closed-in-sign-in`, `jg-closed-in-sign-in`, `lf-closed-for-staff`, `mt-open-in-database`, `mib-place-closed-for-staff`, `paper-names-closed-for-staff`, `papers-linked-closed-for-staff`, `pbs-through-line-closed`, `ro1-closed-in-the-database`, `sh-open-in-database`, `sg275-linked-rules-open-in-sql`.
- Also red and restored here: `ics-second-window`.
- NOT run on this tree, please dispatch: `pla-word-open-in-the-sign-in` (0382); the other 12 of BUTTON-ACTS-1 and 22 of INTERCO-STOCK-1; the 15 of INTERCO-BILL-1; the seventeen older ones that name 0384.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16)
- On `58d2712b5`: typecheck, production build, eslint and prettier on touched files, `regen-shared --check`, expected-red validate (8,469), `git diff --check`, the snapshot (only the known order of `attest_booking_approval` differs), at most 209 shards in a job: green.
- Unit, integration, compiler: all 625 files on `c82ee6a6a`, 8,608 cases passed; red were `customization-two-stage-draft` (cured, point 10) and `performance-budget`, which wants an idle machine and is green on one. The 40 files that touch what changed since: green on `58d2712b5`. Page budget: green.
- PostgreSQL on `58d2712b5`: 27 files, 233 passed, 0 failed, all files of the two companies among them. Earlier on the joined tree, green: `companies-together-rights`, `own-numbering` and its `-edges`, `-guards`, `-ways`, `-large`, `parts-by-section` and `-moved`, `clock-fix-clicks`, `loose-ends-clicks`, `merge-clocked-time`, `time-billing-invoice-type`, `customization-validation-record-button`, `billing-binding-button`, `merge-records`, `open-accounts`, `tax-report`, `own-result`, `ledger-report-reads`, `ledger-statements`, `monthly-books-clicks`.
- Architecture, 51 files. Red, for the orchestrator to run with a real Docker and as a user who is not root: `dependency-boundaries` ("matrix pre-lock guard sweeps a planted stale PostgreSQL container", "... does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition"), `repository-hygiene` ("matrix lock and legacy-process waits fail busy at their bounded deadline"), `test-lock-observability` ("the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease").

## Runs that were not green, and what came of it
- First full run 52169676184 on `2ac41a5e7`, 873 jobs green, two shards not. 208, `three-in-one-together`: the browser's log and the server's were compared while a font was still on its way; the helper waits for it now (green twice: 52175954868, 52175958810). 471: one machine did every step about five times slower and met its 30 minutes; both files green in 52175954868.
- Queue run 52181062994 on `cba37c6eb`: "Customization rules" named two lines as "Width, Length" and the test wants "Length, Width". The read gives them in no order, since batch 281. `blockedBySentence` names them in one order now, numbers as numbers; a unit case holds it.

## Not verified
Hosted CI; the controls named above; every other PostgreSQL file; the combined report with large books and linked papers together.

## Test it yourself
1. Customize, a list, buttons: add "Move to another company", give it your own words, publish, press it: read both companies' entries, say yes.
2. Issue an invoice of 314.00 to one of your own companies, press "Make the bill at the other company": one draft of 314.00 stands there.
