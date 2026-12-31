# STANDING-YES-1: a company's code acts by itself, where the owner said yes beforehand, up to a limit

Status: BUILDING
CI tier: pull request
Branch `packet/STANDING-YES-1` from `packet/BATCH-298` at 4e894de20a. Critical: money, stock, rights, once only, company separation. **RULE ZERO. Which blocks make this, and can a company build the same without us?** The list where workflows and apps ask, its two buttons, and one source more; a company places them itself.

## The owner's words, 30 December 2026
"i want you to tell me if we should have more free written code by our ai and or outside developers so its not only propsoing???" Then, asked "How free should a company's own code be?", they chose **"Free, with limits"**: "Companies tick what code does alone, money included, with amount limits". Not chosen: "Free, except money" and "Always ask first". Each opening goes to the owner by itself.

## FOR THE OWNER, in plain words
**What there is now (slice 1), and it is closed.** A program of a company may prepare almost any ordinary act: issue an invoice, bill hours and lines, take parts out of stock, bring goods in, write off what is never paid, send an email with a paper, book a bank fee. Nothing happens by that. A person reads what the act would do, with its own figures, and does it by their own press, once. What only a person can say, such as a reason, the program cannot fill in.
- **New in the database:** no table, no right, no login. Two small functions inside: `code_open` (the word that keeps this closed in a store with real sign-in: `preparesMore`) and `workflow_prepares_more` (which acts that word is about). Three older ones changed at one place each (migration 0469, the number is provisional).
- **What a taken-over program could do at worst:** put wishes on the list of a person who may do that act. It can state an account, a day or an amount in them; the person reads them as stated by the program and may change them. It does nothing itself.
- **To know before it opens:** an act that nobody in the company may do waits on the list for ever, and nobody is told. And at the update that brings this, a workflow of today that proposes an act which asks its person something is suspended, and says so, until it is published again.
- **It opens on your word alone.**

**What there is now (slice 2), and it is closed.** For what changes a record or makes one, an owner may say yes beforehand. They choose the program, the act, how many a day, the most for one and for a day, and sign it with their passkey. Then the program's wish is done at once, within the numbers; everything else waits for a person as before, and the list says why ("340.00 is above 200.00"). Nothing is done without such a yes. One press stops all programs; to let them go on takes a passkey again. History says that the program did it by itself, by whose yes, and that nobody read it before.
- **New in the database** (migration 0470, provisional): six tables: the yeses with their terms, the count of each day, its sums, what was looked at and how it ended, which design a yes was compared with, and the stops. No login reads or writes them. Thirteen functions that a login may call: owners write down, end, stop and list; the worker takes a wish in hand; the pages do that one act. **No new right and no new login.** Two new things to sign in Decisions: a yes, and going on after a stop.
- **What a taken-over program could do at worst, within one yes:** as many acts a day as you allowed, each up to your most for one, together up to your most for the day; every day, until somebody stops it. Only that act, on that type, in that company, in the fields you ticked. It cannot raise the numbers, sign, or reach another act. **The sum of the day is what you risk; the most for one does not hold back many small ones.**
- **What a taken-over page server could do:** nothing more than what it can do today for a person signed in, and one act of a program at a time inside its numbers; the database counts, not the server.
- **To know before it opens:** of an outside app we cannot see the program. Its yes ends when who made it or where its data goes changes, not when the app itself does.
- **It opens on a word of its own** (`aloneRecords`). One more thing will need your word by itself: for money to go by a standing yes, the books must learn to say "done by a program, for which this owner answers". Today they accept a person only. That page is written (`STANDING-YES-1-kernel.md`) and waits for its read; nothing of it is built.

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

## Slice 2: what was run, and what it showed
- **On PostgreSQL**, on two made-up types (`standing-yes`, 17; `-walls`, 11; `-kept`, 4): at the limit and 0.01 above; the sum of the day and its number, also after signing anew; two at once, held at the counter until both had come to it; the same lease again; three lost leases; a stop between the lease and the act; a person who is quicker; a full day that goes on the next; an amount changed, empty, below nothing, in another currency, or said otherwise by the program; the holder without right, seat or account; another program, another meaning of the act, an approval that came, the type gone; a yes of another company, act, type or program, ended or unsigned; and the store with real sign-in, closed.
- **By clicking** (`standing-yes-clicks`): an app's late fee, from the form to the stop: 85.00 done and told in history, 340.00 waits and says why, "Undo" says that a move goes back on its own page.
- **What it costs:** where no yes lives, one look with 24 wishes open takes 0.7 ms. One act by a standing yes takes 257 ms, a person's reading and yes 298 ms (the middle of 24 each, on this machine, beside other runs).
- **Controls, each run red and put back:** CONTROLS_HERE
- **Found on the way:** the list could not be read under the login of the pages' lists; "the day has one lock" stayed green until the test held the counter for both.

## Not in it, and why
- A move that also does steps, made goods into stock, hand-over and return: a person's press on the record's page until there is one general review.
- An outside app may ask for the acts of the design (issue, bill, stock), not yet for those of an engine: they have no right of their own that an owner could tick for it.
- `depositReceipts`, `voidDeposit`, `matchBankLines`: they pick among receipts and lines that a program does not read.
- The wish of note 2b1cd1f1b, point 5 (ask before a change of roles goes live whether somebody could still answer): not done.

## Red before this lane, not touched
`record-names`, `ready-before-doors`, `record-table-writes` (files of batch 298: `record-changes-read.ts`, 0441), some shards over their time in `test-reachability`; `ci-checkout`, `dependency-boundaries`, `repository-hygiene`, `test-lock-observability` need a whole clone or a real Docker, which this place has not.
