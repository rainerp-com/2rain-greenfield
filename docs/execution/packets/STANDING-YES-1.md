# STANDING-YES-1: a company's code acts by itself, where the owner said yes beforehand, up to a limit

Status: BUILDING
CI tier: pull request
Branch `packet/STANDING-YES-1` from `packet/BATCH-298` at 4e894de20a. Critical: money, stock, rights, once only, company separation. **RULE ZERO. Which blocks make this, and can a company build the same without us?** The list where workflows and apps ask, its two buttons, and one source more; a company places them itself.

## The owner's words, 30 December 2026
"i want you to tell me if we should have more free written code by our ai and or outside developers so its not only propsoing???" Then, asked "How free should a company's own code be?", they chose **"Free, with limits"**: "Companies tick what code does alone, money included, with amount limits". Not chosen: "Free, except money" and "Always ask first". Each opening goes to the owner by itself.

## FOR THE OWNER, in plain words
**What there is now (slice 1), and it is closed.** A program of a company may prepare almost any ordinary act: issue an invoice, bill hours and lines, take parts out of stock, bring goods in, write off what is never paid, send an email with a paper, book a bank fee. Nothing happens by that. A person reads what the act would do, with its own figures, and does it by their own press, once. What only a person can say, such as a reason, the program cannot fill in.
- **New in the database:** no table, no right, no login. Two small functions inside: `code_open` (the word that keeps this closed in a store with real sign-in: `preparesMore`) and `workflow_prepares_more` (which acts that word is about). Three older ones changed at one place each (migration 0489, the number is provisional).
- **What a taken-over program could do at worst:** put wishes on the list of a person who may do that act. It can state an account, a day or an amount in them; the person reads them as stated by the program and may change them. It does nothing itself.
- **To know before it opens:** an act that nobody in the company may do waits on the list for ever, and nobody is told. And at the update that brings this, a workflow of today that proposes an act which asks its person something is suspended, and says so, until it is published again.
- **It opens on your word alone.** One more thing will need your word by itself: for money to go by a standing yes, the books must learn to say "done by a program, for which this owner answers". Today they accept a person only. That page is not written yet.

## Where this stands
- **Slice 1a** is done, here and on `packet/STANDING-YES-1A` (`STANDING-YES-1A.md`). It was carried over by its change and not merged: a merge brings 370 commits of batch 296, which this branch takes from 298.
- **Slice 0**, the design: `STANDING-YES-1-design.md`, read twice (REVISE, then ACCEPT WITH MUSTS), the musts and rulings taken in as "DESIGN 3".
- **Slice 1**: every act of the catalogue that is whole in one transaction and stands on one record may be prepared. The closed list is in `test/unit/step-buttons.test.ts`; what an act is (`nature`) and who may state an answer (`said`) stand once, in `step-catalog.ts`.

## Slice 1: what was run, and what it showed
- `workflow-prepared-acts` (issue, mark as sent and not sent after all, email; two at once; the amount changed after it was read; closed by its word), `workflow-prepared-stock` (slip, out of stock, goods in, a made unit to own equipment and back; stock and books agree after each), `workflow-prepared-bills` (hours and lines). Made-up types; a person does each by their own press, twice at once, and it happens once.
- Every other act was done inside one transaction with all that its commit asks, thrown away, and nothing stayed (`test/helpers/engine-joined.ts`, in the tests of each act). **Two were not whole and left the list:** "Make a copy" opens a transaction of its own, "Book the wear of a month" posts each asset in one of its own.
- **Run once and say (billing):** a draft with lines cannot be archived; its lines first, then the draft. After that the hours, the lines and the periods are free and the next press bills them again (`time-billing`, `billing-drafts`).
- **Found on the way and put right:** "Say yes" was missing on the page of a type whose act hangs on more of the design than four of its parts; a mark "sent" inside a larger transaction was refused by its own approval; a slip's act was looked for on the slip and not on the job.
- The review of what an act makes now shows its lines. An amount and a quantity have a box, with the currency or unit; the record's own page and the general form ask by one file (`act-asks.ts`).

- **Cured after the first read** (on the branch `claude/review-STANDING-YES-1-slice-1`): what a program stated is told as stated on the review, on the ordinary page and for an email address ("Stated by the program, not the address of …"), and a value whose box is closed for the person is left out and named; several cash accounts are asked; more than 500 lines is said; an Issue that needs an approval is refused when prepared, not at the press; the word that keeps it closed also refuses to put one on the list; what no program ever does by itself has one mark in the catalogue (`neverAlone`: selling an asset, letting out what is past its day, “sent” and “not sent after all”). Done once and kept, stock and books agreeing: disposal and a bank line in `books-ease-acts`, waiting costs in `made-cost-beside`, over time in `role-shared-month`, a changed link in `change-link-button`; a payment with several cash accounts and a bill whose lines say theirs in `workflow-prepared-books`. New is also `program-app-asked-slip` (from the owner's tick to a person's yes; the database and the application name the same type).
- **Controls, both run red and put back:** `sy1-code-states-what-is-a-persons`, `sy1-prepares-more-closed`.

- **Cured again after the second read:** a stated choice that hangs on another answer is told by its name, and a stated text of several lines stays told as stated; the cash account is asked only where the paper's own page asks it; a prepared credit says that it lowers no invoice by itself (`prepared-closed-box`, `prepared-credit-words`, `workflow-prepared-books`).

## Slice 1 lands (`packet/STANDING-YES-1-SLICE-1`)
Slice 1 alone, as accepted at e1a12327e7, with `packet/BATCH-303` at its JOINED commit 4c3a964272. Nothing of slice 2 is in it.
- **The two late cures of batch 298 stay as they are.** Both rules for a button that asks nothing leave the same answers (3b89b6704e, b9e23896dd): slice 1 adds nothing of its own there. What a program stated for a box that is closed for the person goes the same way, left out by the look and by the yes. The question whether an app's record was looked at (41886c9612) is asked for an act of an engine that also opens a record, and none of those can be prepared.
- **Cured after the read of the joining:** whoever says yes reads all that the record's own page says before the act, and the yes is bound to all of it: what is billed, what is charged again, which bookings wait. The joining had asked only where a condition of the owner warns. What a move books in another currency is told once. A payment that needs what the bank shows for it is done on the paper's own page, and that is said (written, and not run: no test of ours has such a payment). `program-app-asked-values` has a move without any condition on a record that an app made, through the page.
- **Nothing hangs on the number of the migration** `0489_prepared_acts.sql`. The file names no other one; only the control `sy1-prepares-more-closed` names the file, by its path.

## Not in it, and why
- A move that also does steps, made goods into stock, hand-over and return: a person's press on the record's page until there is one general review.
- An outside app may ask for the acts of the design (issue, bill, stock), not yet for those of an engine: they have no right of their own that an owner could tick for it.
- `depositReceipts`, `voidDeposit`, `matchBankLines`: they pick among receipts and lines that a program does not read.
- The wish of note 2b1cd1f1b, point 5 (ask before a change of roles goes live whether somebody could still answer): not done.

## Red before this lane, not touched
`record-names`, `ready-before-doors`, `record-table-writes` (files of batch 298: `record-changes-read.ts`, 0441), some shards over their time in `test-reachability`; `ci-checkout`, `dependency-boundaries`, `repository-hygiene`, `test-lock-observability` need a whole clone or a real Docker, which this place has not.
