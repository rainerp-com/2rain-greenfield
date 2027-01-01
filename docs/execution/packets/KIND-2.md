# KIND-2: the rest of the blocks say what they need

Status: CODE FINAL for the kinds of the table below; the larger ones are not begun (closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** The check that tells beforehand what in a company's set-up will not fit understands fourteen more kinds of block. Many larger ones are still "not known", and this record names them.
- **An example.** Every line of a bill has to name a lighthouse, and the lines are only booked as machines. The check now says it before anybody works: *a line that names a Lighthouse has to be an income or a cost … this paper books no income and no cost.* Until now the first bill was refused.
- **What you get.** Trees, codes of a partner, meter readings, what is due again, limits on what others take, what a line is booked for, a copy of a record with its lines.
- **What people who work today notice.** Nothing: no page shows the check yet.
- **What it does not give yet.** No record type turns to "nothing found" by this piece alone: each has another cause too, mostly bookings and stock, which `packet/CHECK-JOIN-2` states. Put together for a trial, nine do.

Branch `packet/KIND-2`, from `packet/CHECK-JOIN-1` at 154b806074. `packet/BATCH-307` at 4d2119149 and `recover/KIND-2` are merged in. Grants, migration, table, function, package: none.
**RULE ZERO. Which blocks make this?** None is made: blocks say what they need, and no statement names a trade, a record type or a field.
## The list, written before the first statement
How many types are "not known" and wait for it. First of the twelve designs (108 types that a company built, 264 of ours), then of the 145 designs that the helpers of the repository make (2,306 and 3,226), because of the twelve hardly one uses these kinds.
| Kind | 108 / 264 | 145 designs |
|---|---|---|
| a button for an act of the books; which acts of an engine are placed (`placedThings`) | 0 / 6 each | 0 / 118 each |
| a yes given or sent back by a button; a button over several rows | 1, 2 / 0 | 1, 4 / 0 |
| a paper that is issued only with money on it (`targetIssue`); a credit for goods sent back (`returned`) | 1 / 0 each | 71 / 0, 14 / 0 |
| what a bill is worked out from (`billingPlans`) | 0 / 0 | 140 / 5 |
| a record that a cost is booked on (`costObjectLink`, twice) | 0 / 0 | 110 / 0, 40 / 0 |
| a part of an agreed price (`share`); a step that opens a record (`opens`) | 0 / 0 | 79, 74 / 0 |
| a step of a booking; bills of time, of taken goods; a tax; figures that are asked (`rules`) | 0 / 0 | 47, 41, 38, 28, 23 / 0 |
| a set; a copy; a follower; a file read in; ordered costs; what is due; files and signatures | 0 / 0 | 17, 0, 12, 8, 11, 6, 5 / 0 |
| roles that do not see a value, trees, rules of rows, limits, deadlines, readings, forms outside, erasing | 0 / 0 | 2 or fewer |
## What is stated now, and how it was proven (PostgreSQL in the sandbox, made-up types)
| Kind | File `config-blocks-…` | Pressed |
|---|---|---|
| trees, partner codes, readings, due again, what may be taken | `limits` | R01 to R05 of `config-rest.proof.ts` |
| worth a look; numbers of earlier records | `looks` | R06; the second READ |
| other names, deadlines, budget, ordered costs, erasing | `looks` | R07, in part; ordered costs and erasing READ |
| the record, shop or place that a line of a paper is booked for | `marks` | `config-marks.proof.ts`, 4 of 4, 36 ways |
| a copy of a record with its lines | `made`, `alone` | R08, its way by the button, and the wrong one refused |
| a button for an act of the books, for an answer to a request, and over ticked rows, one by one | `buttons` | READ: another way to an act that states itself |
| what people outside search, narrow and order by; which stages a list calls ready; a line that stands apart | `outside`, `looks` | READ: nothing there writes or refuses |
- **Pressing corrected three things.** What a line names cannot be put away (`MODULE_ARCHIVE_RESTRICTED`). Posting a positive amount requires the issuer to read the record named on the line. A shop or a place asks for no such right. A copy is an act only where a page has its button.
- **No faulty design of their own:** R02, R04 and R07. The wrong one of R05 is "not known", and no fault.

## Independent review repairs

The check uses the ledger role class for each offered account. Other costs,
bank fees and discounts given can name a record. A compulsory record on a
line limited to fixed assets and prepaid costs still blocks issue. A role
outside the catalogue stays unknown.

Before the books start, the issuer needs no extra read. A zero total also
creates no entry. The check asks whether the same person could issue the
paper and read the record when an amount is booked. If it cannot establish
that, the answer stays unknown. It does not advise granting access.
No change to a role, a right, a database function or a posting.

The new cases are in `test/unit/config-papers.test.ts`. The paired database
proofs in `test/postgres/config-marks.proof.ts` cover both sides of each
account rule and the same clerk before books, at zero and on a real posting.
The earlier counts below predate these repairs.

## The count, type by type (before: e4222b88b3)
| | nothing found | wrong | not known |
|---|---|---|---|
| twelve designs, 108 of a company / 264 of ours | 55 / 118 | 4 / 0 | 49 / 146, before and after |
| 149 designs, 2,389 / 3,350 | 241 / 1,264 | 79 / 0 | 2,069 / 2,086, before and after |
| the same, `CHECK-JOIN-2` at 6c06722929 alone, then with this | 341, then 350 of a company | 105, 105 | 1,943, then 1,934 |
No fault is new. Largest design 1.5 s. Causes that are gone for company types: what a line is booked for 40 and 3, ready stages 15, ticked rows 4, answers 2.
## What stays `open`, and what stands in the way of the largest groups (company types, with CHECK-JOIN-2)
- **`billingPlans`, 136,** and time and taken goods on a bill, 41: a price by time rests on bookings, so build them on the joined branch. Not begun.
- **`documentPosting.costObjectLink`, 114.** Opened, not pressed: its link stays when the record is put away, and then the take is refused where stock is in the books (`ledger.costObjectUnavailable`). Smallest change: that one need in `marks`, a limit, pressed in the world of stock in the books of CHECK-JOIN-2.
- **A bill that is issued only with money on it (`targetIssue`), 77; a part of an agreed price (`share`), 72; a step that opens a record (`opens`), 66.** Not begun.
- **Also not begun:** `rules`, taxes, credits for goods sent back, sets, followers, files read in, rules of rows, files and signatures, what a role does not see, forms outside, pages of their own, `askedWhen`, which things of an engine are placed, goods for a shop, one act over all ticked rows, papers that stop when empty, mails. A credit of a paper that names a shop stays open.
## For the join with CHECK-JOIN-2
A trial merge met `config-blocks.ts` and `-buttons.ts` (imports; take its `withRights`, mine has the same shape), `config-keys.test.ts` (both lists) and the lists that `regen-shared` writes. Only the count was run on it, no test.
## Gates (sandbox; no run on GitHub)
- **On 24104170ed:** `pnpm typecheck` and `pnpm build` pass, `regen-shared --check` clean. On bffd15c071, the same but for a shard tag: 360 unit tests in the files of the check, `check-expected-red.sh`. eslint is clean on its last code.
- **PostgreSQL**, before the last merge of batch 307 (five tests of its own): `config-rest` 3, `config-papers` 24, `config-marks` 4, all pass, no way refused; three of four parts of `config-alone`, before the cures in `marks`.
- **`test/architecture`** without `record-claim-fidelity` and `test-lock-observability`: red are two of `ci-checkout` (a full git history) and one "matrix …" (a real Docker). Four of `dependency-boundaries` ask for Docker too; the rest of that file was cut off and is not claimed.
- **Red, and not from here:** the naming check counts six names in `config-blocks-books.ts`, `-bills.ts` and `-buttons.ts`, which came with CHECK-JOIN-1. CHECK-JOIN-2 has none of them any more: take its text at the join. The full suite was not run.
