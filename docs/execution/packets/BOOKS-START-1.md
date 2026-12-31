# BOOKS-START-1: the first day of the books

Status: BUILT (slices 1 and 2 are ACCEPTED at 8cfe3c5874; slice 3 is cured after its third read, and that difference waits for its read)
CI tier: pull request
Branch `packet/BOOKS-START-1` from `packet/BOOKS-PARTS-1` df6d767efb. Critical: money, rights. Merged: BOOKS-PARTS-1 at 15749a4f5b (accepted), BOOKS-IN-1B at 94fede22f7 and then at 2022dd7b20 (accepted). What is said of the code was read in it.

**A company adds this by** taking "Books for a small shop" in Customize: it is then offered on Today, to who may set up the books, while the company has none; **sees then** what it said yes to and nothing else; **and without it** (or after "Not for me") never sees it again.

## The cures of the fifth read (`reviews/BOOKS-START-1-5.md`), all in 0466 behind `7f7b585996`

| What was wrong | How it holds now | Test | Control |
|---|---|---|---|
| **Must 1.** Where the first day stays, ordinary entries that a list of the set brought in counted as the company's own: such a set could never go back | The run asks for itself: what its lists brought in is left out with its opposites, also once it went back; of any other run only what went back. What else is booked on a paper that was carried in is the company's own | `ready-set-lists-entries`: entries alone; entries and balances, in a later run; beside an own invoice of 99.99 only that is named | `bs3-its-own-entries-hold-a-set` |
| **Must 2.** Whoever had finished any job in the company could ask | Only who may set up the books, or brought a list of that very run in | `ready-set-lists-only`: a person with a finished job of no set is refused | `bs3-rests-told-to-anybody` |
| Should 1: a list of which all was there already gave a fault | Its job is of the run too, whatever it made | by reading, no case | |
| Should 2: point 3 of the owner's list | Said anew below | | |

Where the set takes its own first day back, entries of such a list keep that day for good, as the ledger has it. `ledger_start_held` is the text of before the fourth read again. New and inside only: `ready_set_brought`, which tells what the lists of the sets of a company brought in.

## The cures of the fourth read (`reviews/BOOKS-START-1-4.md`), on top of BATCH-301

**Which commit is what.** `c05f752e56` merges `packet/BATCH-301` at exactly `a7c40bb549`; what comes after it is the cures, their tests and what the join needed. Our migration is **0466** here, behind 301's 0465: the stream takes no gap, so 0488 and on is given by `renumber-migrations` at the join. It is one file, and it has to stay behind whatever states `ledger_set_books_start`, `ready_set_step_done` or `opening_bills_read`.

| What was wrong | How it holds now | Test | Control |
|---|---|---|---|
| **Must 1.** An own entry held the lists of a set only where the set itself had set the first day. With that day set by hand, 5,000.00 went from under an own invoice of 99.99 | Whenever a list that posts goes back, the books are asked what the company booked itself, before the yes and again before each thing goes. If there is any, nothing goes, and the page names the entry | `ready-set-lists-by-hand` (day by hand, "First day" unticked; before the yes, and between the yes and the first step), `ready-set-lists-only` (a made-up set of lists alone) | `bs3-own-entry-under-a-day-by-hand` |
| **Must 2.** The owner's list left out that a live read tells one thing more | Point 2 below, and the comment in 0466, say it | no code | |
| Should 1: a run could be put away over a list that was coming in | Refused, by the page and by the database | `ready-set-lists-only` | `bs3-put-away-over-a-list` |
| Should 2: what "Yes, leave these as they are" ends | A sentence above that button, where some of it went already | no test | |
| Should 3: somebody else's list under way | The refusal says that they stop it, or an owner of the business | `ready-set-lists-only` | |
| Should 4: a begun statement under a set with lists | Tried: nothing goes, and no yes | `ready-set-lists-back` | |

**Seen red first** on the merge without the cure: in `-by-hand` the balances stood as "Done" under the invoice, and before the yes the page answered 200 in place of 422.

**FOR THE OWNER: function 1 below answers one more question, to one more person.** `ledger_start_rests` is also asked where the first day stays. Then it may be asked, beside who may set up the books, by a person who brought a list of that very run of the set in; without the right to set up the books or to read the journal they learn only that something was booked, no number and no day (`bs3-rests-told-to-anybody`, `bs3-entries-told-without-the-right`). It still only reads, and is closed with the page of sets.

**Decided here**
- **Openings that somebody brought in by hand hold nothing** where the first day stays: they do not rest on what the set brought in. Where the set takes its own first day back they hold that day, as before.
- **An own entry holds for good**, also one that is older than the lists, or that was turned back since (not one that a set brought in, see above): the same as for the first day. A single list can still go back on its own page, and the refusal says so.
- With the first day set by hand, "Put back what was taken back" shows that step ticked again and refuses it in words; it is unticked once more. Not changed.

**What 301 changed for this branch.** Its 0454 puts the guard against robots on the four tables of the sets, so ours are gone from 0466; git had joined both without a word, and the second would have stopped every new database. The pin of the assistant's words holds what both sides added. Our suites are 930 to 933.

## The cures of the read of slice 3 (`reviews/BOOKS-START-1-code-3.md`), and the merge of BATCH-299

**Which commit is what.** The end of the cures is `06292362c1`, on this branch alone. The merge of `packet/BATCH-299` at exactly `7d7ed48c22` is the merge commit after it, with what the join itself needed; after it only this record and what the tests of the join found.

**FOR THE OWNER, new beside the four points below**
1. **`platform.ledger_start_rests`** (login `north_star_runtime`, reads): tells who may set up the books of a company what would keep the first day where it is if given openings went back: why, and at most three journal entries by number and day. No amount, no name. It changes nothing. Closed in the real sign-in with the page of sets.
2. **`ledger_set_books_start`, LIVE, is said anew once more** with the same answers: its conditions moved into one inside function (`ledger_start_held`), which function 1 asks too, so that the two cannot part.
3. Inside only, for sets: a guard (`ready_set_list_waits`) lets no new yes in, and no "Put this away", while a list of the yes before is still coming in or going back. (That the robot of a workflow can stand in no column of a set that names a person is in 0454 since BATCH-301, not in this branch.) No new table, right, role or login.

| What was wrong | How it holds now | Test (`ready-set-lists-…`) | Control |
|---|---|---|---|
| **Must 1.** Taking back began although it could not end | What has to stay is asked before the yes AND before each thing goes: an own entry, a payment on a paper, a closed month, a statement, stock, another person's list. Then nothing goes and the page says what and why. 5,000.00 and an own invoice of 99.99; papers of 1,200.00 (paid) and 300.00 | `-back`, `-edges` | `bs3-back-over-an-own-entry`, `-asked-only-before-the-yes`, `-back-over-a-paid-paper` |
| A paper that went in between was lost by "Put back" | A step of its own brings what is missing; the rest stays that of the step before, and both go back with the set | `-back` | `bs3-missing-not-put-back` |
| **Must 2.** The first day moved between the yes and the balances | "Booked on 30 April 2026" stands in the review and in the mark; at its turn the list stops: "The books start on another day than was agreed" | `-told` | `bs3-another-first-day` |
| Should 1: old months without their notes | They are worked out before the yes, over the balances of the same yes: notes and differences are read there | `-told` | |
| Should 2: a last list that came in in part | The page goes on saying so, also loaded again | `-told` | |
| Should 3: "Change what is left" over a list under way | Refused, by the page and by the database | `-told` | `bs3-a-second-job-over-the-first` |
| Should 4: missing tests | Put back with lists; a second person who takes back | `-back` | |
| Should 5: found among the last 100 jobs | Found by its own key | `-told` (101 jobs in between) | |

**Decided here.** An account that is used goes on staying by itself and is named, as in slice 2: it does not hold the rest. A paper that was voided by hand counts as gone when its list goes back; before, the list stuck on it.
**Limits.** Between the last question and the first entry there are moments, and a list is taken back in pieces: an own entry booked just then stops it at the next step, and what went can be put back. While a list is under way "Take it back" waits too; it can be stopped on its own page. `ledger_start_rests` names an own entry that was turned back as well: the first day stays with it for good, as before.

### The merge of BATCH-299
0443, 0444 and 0445 (0452 to 0454 since 301) are its text to the letter; our 0412 to 0414 are gone and 0415 became 0446 (0466 since 301). It says `ledger_set_books_start` last and changes two phrases of `opening_bills_read` (the second: it tells the currency the books are kept in, to who may bring old papers in there). `file-import-jobs.ts` has this branch's one reading of a file and 299's `whose`; the cure of `placed-things.ts` stands once, this branch's, beside 299's `known` and `askedSources`.

| What git joined silently wrong | Now | Test, control |
|---|---|---|
| Balances in USD, given or typed, were agreed to and refused halfway | Refused before the yes, in 299's words; nothing is done | `ready-set-lists-home`, `bs3-another-currency-agreed-to` |
| Papers in USD were in no comparison with balances in CAD, and booked at a rate nobody read | **Ruled: refused before the yes** in words that say the way: leave them and the balances out, bring them in on their own page, then the balances | the same |
| On its own page a list of papers in USD did not show its rate either | The rate of each stands before the yes | the same, last case |
| Names were looked up without the codes of partners, in a set, and in 299 also in every list whose rows have lines or a step | All find a thing by the code of the partner in the same row, and whose numbers a column holds is in the mark | the same, `bs3-a-partners-code-unknown` |
| The made-up set of the tests asked the kind of an account as text | A choice, as since BOOKS-EASE-1 | all of `ready-set-lists` |

## Slice 3: old books, typed or as lists, under the one yes

**The reader starts from 9172ed9a81** (the merge of `packet/BOOKS-IN-1B` at 94fede22f7, a commit of its own). Put together by hand there: the act on a row of a list of accounts is called `putAccounts`, because `putAccount` is the button of BOOKS-PARTS-1 (both stand in one catalogue); `0408_ready_sets` is 0414, after 0413; a double import and a double key in a test helper; the lists of doors, words, fields and numbers hold what both sides say. `stepKind` (BOOKS-IN-1) and seven names of slice 2 were missing in `staff-kind-fields.json`, a red test on both branches, and so were the five of slice 3 (`lists`, `typed`, `of`, `sides`, `currency`): each only names or reads, `step` itself stays closed, and `declareReadySet` as a whole stays closed for the assistant and for staff until its own review.

**The accepted BOOKS-IN-1B, 2022dd7b20, is merged as a second commit of its own**, as the note FOR THE LANE said. 0412 and 0413 are its text, unchanged; 0414 and 0415 say none of their functions anew. By hand: in `file-import-jobs.ts` its order of the months (`inOrder`, `wave`, `goTogether`) stands in the one reading of a file that this branch made of two; two of its sentences in `refusal-words.ts`; the numbers of three tests of this branch are 884 to 886, because it took 882 and 883.

**FOR THE OWNER, what needs your yes before the join**
1. **The ledger's own functions that are LIVE and change with this branch.** Slice 3 changes none that writes. By slice 2, three (its list below: the first day may move, may be taken off, an account may be switched off without a first day; and one new refusal). By BOOKS-IN-1, merged here: `ledger_write_entry` takes entries dated before the books start, for old books by month alone, each with its exact opposite; and the readers and checks in the table of `BOOKS-IN-1.md`. That record is the whole list for them.
2. **`opening_bills_read`, LIVE** (north_star_runtime, reads; two phrases). The first: the page of old papers failed for a company without books, from about the sixth time it was opened; now it says that the books have not started. The second changes the answer for a company with books: **that page is also told which currency the books are kept in, so whoever may bring old papers in there can learn it.** Nothing else of the answer changes.
3. **One yes covers lists.** A person reads the rows and sums of each list and gives one yes to all of it; the lists then come in one after the other under that yes, each with the rights and checks of its own page. No new right, role, login or table. New and inside only: `ready_set_list_done`; said anew, inside only: `ready_set_step_done` (whether a step of a set is done).
4. **A new step "Old books" in "Books for a small shop"**: three ready pages of files (accounts, balances, old months). Who does not take it has none of them. Everything stays closed in the real sign-in.

**What a person does.** "Start the books" asks what each account held or owed the day before, and has a place for each list this app takes: accounts, open papers of every type that has such a page, balances, old months. "Give a list" leads to that list's own page of files; what it asks (columns, currency, a word nobody knows) is asked there. Back in the set all of it is read on one page, and one yes does it.

| Rule | How it holds | Test |
|---|---|---|
| A list wins over what was typed | what was typed is only held against it, and each difference is said before the yes | `ready-set-lists-edges` |
| Without a list, what was typed is the list | what the papers of the same yes put there is added as rows, and the rest stands on "Opening balances" as a row the person sees: 5,000.00 held, 320.00 owed, 1,500.00 and 450.00 of papers give 5,730.00 | `ready-set-lists` |
| What no list names is said | "1100 Customers holds 1,200.00 CAD here, from open papers, and is not in the list": no yes until it is answered | `-edges` |
| What was agreed to is what comes in | the list has a mark of all its rows; another one, another sum or a wrong row stops the run, with both figures | `ready-set-lists` |
| Once | the job of a list begins under the key of its step, in the transaction that lets the step through; two presses at once, and a server that goes away | `-people`, `ready-set-lists` |
| Back: last step first, and the first that stays stops it | months, balances, papers, then the first day, then accounts; what is behind one that stays is not touched | `-edges`, `-people` |
| Begun again | accounts that entries stand on stayed; a set passes over one that is there with the same name and kind, and says so | `-people` |
| Other companies and people | nothing of a list is seen in another company; a second person sees its name and gives it again; who lacks a right of a page is told which | `-people` |

**General, for every set.** A step may be done with lists (`lists`): it names an act, never a page or a type, and takes a list for each page of files whose rows do that act. Five acts say that they may (`onRow.inSet`). A company makes such a set under "New set" like any other. The proof is a made-up set over the pages of another design.

**Decided while building**
- **Before the yes a list is read and added up, not tried.** The ledger writes one opening entry in a transaction, so papers and balances cannot be tried together. The first day, the accounts and up to 250 rows of a list of accounts are tried; what the lists of papers will put on an account is worked out and held against the balances. The ledger compares all of it again when its turn comes (ruling 1 of the design read).
- **Behind lists that go back, the first day and the accounts are read again at their turn**, because nothing of them can be tried while the lists stand.
- A list of accounts goes back after the first day, as the typed ones do.

**Found by the last run, and cured**
- *A page of accounts that did nothing.* Where BOOKS-PARTS-1 and BOOKS-IN-1 meet: a company without the button "Put account" could publish "Accounts from a file" in Customize and got no page, because the act was closed as one that nobody placed. A page of rows on a list that is there now keeps its act (`placed-things.ts`, test there).
- *An old stop told again.* While a list came in for longer than one press lasts (8 s), the page showed what had stopped it before and did not go on by itself. Nothing was booked twice or missed. A stop now belongs to its step, and a press that is still at work tells none. Test and control `bs3-an-old-stop-told-again`.
- *Kept to one's own journals.* The three lists of the beginning of the books (slice 2) are now asked whole, as every other list over the books: whoever may only see their own journals is told nothing there. A test on this branch had been red for it.

**Limits.** Customize offers a page of rows also on a list this company has not placed (the journals, before the step "Books"); once published it is not there until the list is. A file is kept for seven days, for the person who gave it. Only who brought a list in takes it back here, and within 90 days. Old months are held against the balances when their turn comes, not before the yes. With more than 250 rows of accounts, the words of the lists behind them are asked at their turn. Where a company has several accounts that customers' papers could stand on, only the ledger compares them. A shop's own invoice type gets its page of open papers in Customize, by hand.

**Old months** stand last in the run. With the cure of must M1 they come in first to last and go back last to first, and the balances under them stay while one of them stays. A set takes one list of months; a longer one comes in on that page, where the months that stand are read with it.

## Slice 2, as it is built
**FOR THE OWNER: three changes are LIVE in the real sign-in from the day of the join, and need your yes before it.** The page of the sets and the change that makes one are closed there. "Set books start" and "Put account" are not: whoever may set up the books uses them there today. Before, all three were refused:
1. They can move the first day of the books while nothing stands but openings that were taken back whole.
2. They can take the first day off in that state, by sending the task without a day (its form there refuses an empty day, the task itself does not).
3. They can switch an account off while the company has no first day.

**And one refusal is new, live from the same day.** Today a company with nothing booked at all may still move its first day. From the join it can no longer do so once a month is closed, a bank statement is begun, or stock that is kept in the books has moved, even with nothing booked.

**No tax rows, on purpose.** Rates come from the accountant. The set proposes none, and no tax is charged that nobody entered: a person enters it on the page "Sales tax".

**Two yeses, not one.** The parts and the set come by the ordinary approval of a change in Customize; the first day and the accounts by the one yes of the set. A release is approved and published outside the transaction of a step and leaves no receipt under its key, so it could be neither rehearsed nor found again after a lost answer.

**What a company does.** Customize, "Books for a small shop", step "Books" (it brings the set too). Today: "The books of this company have not begun yet. Start them?" It says the first day and where it is, and saves: the accounts of that place stand there, to change, untick or add to. One yes. `books-start-clicks` does it from nothing to the first invoice (99.99) and the first bank line (4.50), each account by hand.

**New for the owner, beside slice 1**
| Function | Login | In the real sign-in | In plain words |
|---|---|---|---|
| `published_start_rows` (new) | north_star_module_runtime, reads | closed: nobody can make a list over an engine's rows there yet (`staffMakesLists`) | The accounts this program proposes for a place; the same for everybody, only for who is signed in |
| `ledger_start_stands` (new) | same, reads | closed, the same | For who may set up these books: the first day, and which papers were issued while there was none and are in no books still. No amount, no name |
| `ledger_set_books_start`, `ledger_apply_books_start` (said anew) | callers as before | **LIVE** (1 and 2 above) | The first day may move or be taken off while nothing stands but openings that came to nothing on every single day, no paper that was carried in stands, nothing is closed and no bank statement is begun; never off once stock is kept in the books, never moved once stock moved |
| `ledger_apply_account_put` (said anew) | as before | **LIVE** (3 above) | An account can be switched OFF without a first day; all else still wants one |
| `ready_set_keep`, `ready_set_go` (said anew) | as before | closed | Over a yes of which all is done it begins anew; what was begun and of which nothing is done can be put away, by a person with every right |

No new right, role, login or table.

**The read of slice 2, cured**
1. *The first day stays while a paper that was carried in stands*, also when two of them come to 0 together. Test in `open-item-carry-in`: an invoice and a credit of 100.00, the day stays; both voided, it moves. The refusal says so in words.
2. *The review and "Go on" ask what holds the set back*, unless something of the run stands AND the list the set begins (`offered.noneIn`) is known to have a row; empty or unreadable, they ask (`heldBackNow`, for every set). Tests in `books-start-clicks`: a yes cut off before its first step; a taking back cut off halfway (the day gone, an account standing) and put back, 422; a yes to that putting back, cut off, and "Go on", 409. Each with a paper issued in between, and no first day after it. What is left can still be taken back.
3. *The owner's table*, above.

**A third place was looked for: there is none.** Offering and saving ask by "somebody began it"; saving begins nothing, and the review asks again. That a set cannot be used (`cannot`) and "Put this away" also look at what stands, and neither begins anything.

**A late "Go on" after a run was put away** says "It was taken back or put away, and nothing of it is left to do". The database does not tell the page which of the two it was; one sentence that is true for both needs no function said anew.

**Shoulds:** (1) said in 0414: a bank statement begun in the same moment is not seen, nothing is booked by it and it can be discarded; to lock there would say one more live function anew. (2) Revisions go on counting from run to run, so no old page fits a newer run, for "Begin again" and for every other button. (3) "Put this away" on what was begun and of which nothing is done, also after a yes that did nothing; the run before it is there again and can be taken back. (4) A paper that was brought into the books since is not listed any more. (5) *Nothing to change:* `customer_credit` ("Credit of customers") stands in the set already, and its 33 kinds are the 33 of the ledger. The sentence stays too: the database can adopt such a paper, but the program has no act for it (its carry-in only makes new ones), and it could only be done after the books began. (6) Controls for switching on without a first day, a closed month and a statement; not for stock, `once` and the savepoint.

**General, for every set**
- **Rows from a list** (`from`): a question proposes the rows of an engine's list, by another answer. Changed by hand they stay; another place brings its own.
- **Held back** (`offered.unless`): a list with a row holds a set back and says why; asked again before the yes. Here: papers issued before the books (must 1 of the design read).
- **A set reads its lists.** A release carried only the lists of its pages, so a set that was offered by an engine's list was never offered (a fault of slice 1). Cured in `engines-in-use.ts`.
- **What goes back first** (`keeps`): the first day before the accounts. If it has to stay, they stay with it, in the review and at the step. A company that issued without books starts, takes back and issues again; cut off halfway it can issue already.
- **Begin again** once all is done, but not with an act that is done once for a company (`once`); then it says so.
- **A row that is done and then changed** says that the change does nothing. **A lost yes or save** says "not known yet"; a lost step has the button "Go on", also when the set was taken off meanwhile.

**How long it reads (should 2).** 100 accounts, 50 of them in use, on this machine: reading what taking back does **43.0 s before, 4.0 s now**; before the yes 3.5 s; 50 that are switched on again 3.7 s; the yes with its 100 steps 12.6 s. A refused step is undone by a savepoint and the rehearsal goes on; an act that posts begins the whole again, because the checks of a posting refuse rows under one. A rehearsal that runs out of time says that.

**Not in slice 2:** stock (the act is no act of a set yet, and FIRST-STOCK-1 comes with batch 290); an invoice type of its own; lists to choose from in its form (BOOKS-EASE-1 is not accepted yet); "the first of this month" standing in the day.

## Slice 1, as it is built
**FOR THE OWNER, all that is new:** four functions, for the login `north_star_runtime` only, and four tables no login may read or write. No right, role, login or kind of account. All closed in the real sign-in: the pages are wired in the local demo only, and `declareReadySet` waits for its own review (`staff-review-kinds.ts`).
- `ready_set_read`: shows a person who holds every right of the set, and of all that was done by it, what was filled in, agreed to and done. Who holds only some learns which are missing and that somebody began; who holds none learns nothing.
- `ready_set_keep`: saves half-filled answers, for who holds every right; or this person's own "Not for me", for who holds one of them.
- `ready_set_go`: keeps a person's one yes, lets that person's next step through, notes why a step stopped, and takes back. Never for an AI or a robot.
- **`ledger_account_used` (new with the cures, must 4):** tells who may set up a company's accounts whether the books use one by now: an entry stands on it, a setting names it, or nothing. No amount. It changes nothing. No ledger function was changed.
- Seven helpers inside the database, which no login may call.
- Tables: `ready_set_runs`, `ready_set_versions`, `ready_set_stops`, `ready_set_passed`. Rows are only added.

**The migration number.** The order says 0420. Migrations have to follow each other without a gap, and this branch ends at 0407: as 0420 nothing starts here. So the file is `0414_ready_sets.sql` on this branch, and the joiner makes it 0420 with `scripts/renumber-migrations.mjs`. The number also stands in `ready-set-words.ts` and in the controls.

**A company makes one itself** in Customize, "New set", or by a sentence to the assistant: it picks acts, and the set asks what they need. Its design holds it (`readySets`), and it is changed and taken off there. Nothing of ours is shipped yet: "Start the books" is slice 2.
| Where | What |
|---|---|
| `ready-set-schema.ts`, `ready-set.ts` | What a set is, why one cannot be used, what its answers come to, how it goes back |
| `step-catalog.ts` `inSet` | An act says itself that it may stand in a set, what it says there, and how it is taken back. Two do: `setBooksStart`, `putAccount` |
| `ready-set-run.ts`, `ready-set-screen.ts` | The one runner and the one page, at the address `readySet` |

**Decided while building**
- **A rehearsal before the yes.** All steps are done for real in one transaction that is undone. So a refusal is known before the yes, also of a step that rests on another.
- **Done is told by the receipt** the act itself left under the one key of its step; no row of ours says it. The step is let through in the same transaction that writes it.
- **Everything an act says is compared**, not only its figures: also a changed company name stops it, and both are shown.
- An account by itself is switched off, and switched on again when the set is done anew.

**The four musts, cured**
1. *Taking back that stopped can be read and agreed to again.* What stands is always told in the order it was done, and compared in one way. Test: the second of three renamed after the yes; a second person finishes another one.
2. *Taking back that is finished is over by that alone.* A run with nothing left to go counts as ended in `ready_set_now`; there is no second write any more. Test: the server goes away after the last COMMIT is on disk and before its answer. That test found one more fault: such a loss drew a fault page, not "not known yet"; cured. Where all that is left has to stay, a yes to that ends it too; before, the set was blocked there as well.
3. *A set changed after the yes.* Every step keeps the right of its act, every version all rights it takes to read it, and both are asked beside those of today, in the database. Acts are known from the set and from what was done. A step is named by its place and its act. Test: `ready-set-changed`.
4. *What the books use stays, with the reason,* before the yes and again at the step, under the lock of the account. The act says that it asks (`unlessUsed`), its engine answers (`usedBy`), the runner knows no act. Uses are found by the foreign keys to the account, with the columns each key has, so a new table that names one by a key counts by itself. **Two settings name an account inside JSON, where no key can stand, so the function knows them by name:** a journal that repeats (by number), while a month it speaks for is neither drafted nor closed, and a chosen cost way (by ID), while a day it speaks for is not closed; a paper may still be dated there. A stopped journal holds nothing. A test lists every column of words, JSON or several keys in the books' tables with why it names no account (`account-naming-columns.ts`), so the next one makes it red.

**Shoulds taken:** 1, 2, 3, 5, 7, 8, 9 (4,000,000 characters), 10, 12. For 5, no test makes a release that gives an act another operation. 4, 6 and 11 stand in the design under Slices.
**Known limits:** a draft of a paper or a journal that names the account by its number does not keep it on: it is refused at its own yes, by name, and another account can be chosen. An asset, a cost way or a repeating journal saved in the same moment as the taking back can still name an account that is off a moment later; its booking is then refused by name. Whose right comes from a tick for one company cannot use a set: the database says that the right is missing.

**Not in slice 1, though the design names it:** the design change as step 1 of the one yes (now a set whose act stands nowhere says which one is missing); posting acts and their lines by account, side and amount (no act that posts may stand in a set yet, and one that may has to give them); rows for "Records from a file"; copying a set of ours; the mark of what the assistant filled in (its tool is slice 4). The rights of today's set are said to the database by the program, as for file imports (0377); each act asks its own right again.

## Test it yourself
0. *Slice 3:* take "Old books" in "Books for a small shop" too. In "Start the books" type 5,000.00 as held by the bank, or give your old balances as a list; read what it does, say yes, and take it back.
1. A company without books: Customize, "Books for a small shop", tick "Books" and "Bank", approve, publish.
2. Today, "Start". First day, British Columbia, "Save for later": the accounts stand there. Change one, add a credit card.
3. "Read what it does", untick one, "Yes, do all of this". Then "Take it back": all of it goes. Start again, post one journal, and it stays, with the reason.

## Next
A read of the difference since `7f7b585996`, the cures of the fifth read. The owner's yes to the points of slice 3 and the three live changes of slice 2, before the join. Slice 4, the talk. For the joiner: the list at the end of `reviews/BOOKS-START-1-code-2.md` and section 10 of `reviews/BOOKS-IN-1-code-2.md`.

## Gates
**Of the cures of the fifth read.** Green on PostgreSQL on the last code: `ready-set-lists` (all nine files; `-entries` is new, 3 parts), `ready-set-first-day`, `-back`, `-people`, `books-start-clicks`, `open-item-carry-in`, `standing-authority`, `migrations`, `application-grants`, `engine-grants-explicit`. Red for the words they name: `bs3-its-own-entries-hold-a-set` (new), `bs3-rests-told-to-anybody`, `bs3-entries-told-without-the-right`, `bs3-own-entry-under-a-day-by-hand`, `bs3-back-over-an-own-entry`; `validate`: all 9,639 name live text. Both type checks and the lint of what changed are clean, `regen-shared --check` is current, `db/schema.snapshot.json` is made anew, and the four architecture files that name such things are green. Not run again: what the section below lists and these lines do not touch.

**Of the cures of the fourth read, all on the tree with BATCH-301.** Node 22.22.2.
- **PostgreSQL, green:** `ready-set-*` (14 files; `-lists-by-hand` and `-lists-only` are new, 3 and 4 parts, `-lists-back` has one more), `books-start-clicks`, `ledger-books-by-hand`, `opening-bills`, `open-item-carry-in`, `books-in-back`, `-papers`, `-twice`, `moving-over`, `-order`, `-months`, `file-import`, `-rights`, `bulk-jobs`, `closed-parts-in-sets`, `standing-authority`, `migrations`, `application-grants`, `engine-grants-explicit`. The three files that were red with BATCH-299, `books-parts-older`, `books-ease-written` and `books-ease-jobs`, are green with 301.
- **Controls, red for the words they name:** the four new ones of the table and the note to the owner, and two whose text or cases moved, `bs3-back-over-an-own-entry` and `bs1-first-day-over-a-carried-paper`. By a script here, not by `expected-red.mjs run`; its `validate` says that all 9,638 name live text.
- **Both type checks**, lint and format of what differs from a7c40bb549: clean. `db/schema.snapshot.json` made anew; the other picture did not change. `regen-shared --check` current. Each of the 16 checks that `preflight` named was ok; a time limit here cut it off before its last line.
- **Unit** (the files that name what was touched, 1127 parts), **architecture** (533), **compiler** (243), **contracts** (94), **agent** (116): green, after three cures of lists: two readers of the books named, a shard for the new files, the pin of words. Red for want of a real Docker: `dependency-boundaries` (3), `repository-hygiene` (1). In **integration**, 16 parts of `code-room` cannot read the program Node where it lies on this machine; the same 16 are red on a7c40bb549 here.
- **Not checked:** the whole PostgreSQL suite and the browser; the other controls again; the sentence of should 2; stock that moved under a set with lists.

**Of the cures and the merge.** All on the merged tree unless it says otherwise; Node 22.22.2. The six files of lists, `moving-over` and `books-start-clicks` ran once more on the last code. `moving-over-clicks` ran out of time beside others and is green alone.
- **PostgreSQL, green:** `ready-set-*` (12 files; `-lists-back`, `-told` and `-home` are new, 7, 6 and 5 parts), `books-start-clicks`, `moving-over*`, `opening-bills`, `open-item-carry-in*`, `batch-299-old-books`, `file-jobs*` (eight), `books-in-back`, `-entries`, `-papers`, `-twice`, `-told`, `ledger-books-by-hand`, `ledger-journal-core`, `staff-books-start`, `staff-open-kinds`, `books-parts`, `-three`, `-wall`, `books-ease-acts`, `file-import`, `-changed`, `-rights`, `import-rows`, `record-with-lines`, `partner-codes`, `bulk-jobs`, `bulk-rest`, `sales-tax-clicks`, `starter-install`, `application-grants`, `engine-grants-explicit`, `migrations`.
- **Red for what BATCH-299 brings, and not cured here:** `books-parts-older` (an older company cannot take the new version of "Books") and one case of `books-ease-written` (a bank line in USD in books in CAD), and `books-ease-jobs` (its own buttons do not fit together), all three run on 7d7ed48c22 too; and one case of `standing-authority`, now for three columns of CURRENCY-1 alone (`currency_exchanges`, `_month_ends`, `_setups`: `principal_id`). What it said of the sets is cured. All of it is on the board. And `staff-review-kinds` wanted one word (`apart`, how a sum of a report is told) in a list; it is there now, **for the reader**.
- **Seen red on e58c827509 with these very tests:** all seven cases of `-back` and all six of `-told`. The own invoice between the yes and the first step shows the harm itself: the 5,000.00 and both papers are gone, and only the 99.99 stands. The last case of `-back` falls there only with those before it; the payment has its own control. `-home` is about the join: its controls bring the old answers back.
- **Controls, red for the words they name:** the eight new ones, `bs3-back-in-part-is-back`, `bs1-other-than-agreed`, the five of the first day and `ledger-books-start-locked`, which follow the conditions to 0446; and two of the joined batches whose text moved (`b293-whose-numbers-in-a-workbook`, `b299-a-file-page-keeps-its-step`). Each change was put in, its file run, and the cases and words that fell compared with what the control declares, by a script here and not by `expected-red.mjs run`; that one's `validate` says that all 9,329 name live text.
- **Both type checks, lint and format** of all files that differ from 7d7ed48c22 are clean; `db/schema.snapshot.json` made anew; `regen-shared --check` current.
- **Unit and architecture:** some 60 files, green. The words pins of `company-rule` were compared as text with 7d7ed48c22: only this packet's words differ, and they are taken again. Red as before, for want of a real Docker: `dependency-boundaries` (4), `repository-hygiene` (1), `tenant-completeness` (1); `preflight` (1) ran out of time beside others, and its check alone is current.
- **Not checked:** the whole PostgreSQL suite; the other controls of the merged batches; the starters but `starter-install`, on PostgreSQL; `customization-upgrade` to its end (it ran out of time here); a real assistant; how long a list of thousands takes to be asked what stays; a begun bank statement and stock that moved under a set with lists (the first day asks both in one text, `ready-set-first-day`).

**Of slice 3**
- **PostgreSQL, green after the merge of 2022dd7b20:** `ready-set-*` (nine files, three of them new: 8, 7 and 6 parts), `books-start-clicks` (12), `moving-over*` (seven), `file-jobs*` (eight; `-assistant` was red once beside others and is green alone, as in `BOOKS-IN-1.md`), `file-import*`, `import-rows*`, `record-with-lines*`, `books-in-back`, `-entries`, `-papers`, `-twice`, `-told`, `books-parts*` (five), `bulk-*` (four), `opening-bills`, `open-item-carry-in*`, `ledger-books-by-hand`, `ledger-journal-core`, `staff-books-start`, `staff-open-*`, `starter-*` (eight), `sales-tax-clicks`, `migrations`. Before that merge only: `books-in-chat`, `-clicks`, `-tax`, `-many`, `bulk-stock-days`, `application-grants`, `engine-grants-explicit`.
- **Both type checks (`--noEmit`) and the lint of the touched files are clean**; the shipped release is unchanged; both pictures of the database and the shared lists are current.
- **Unit:** some 80 files that name what was touched, green at the end. Red on the way and cured here: missing names in `staff-kind-fields`; one coverage decision; the words pins of `company-rule` (compared as text: only this packet's words differ); `starter-complete-own`, which counts the new step; `source-report-rights`.
- **Architecture:** all but `test-lock-observability` (it hangs as root, as before). Red: `dependency-boundaries` (3) and `repository-hygiene` (1), which need a real Docker. `general-blocks` lists two new addresses of pages of sets, `LIST_FOR` and `LIST_ANEW` (**a critical file, for the reader**); `record-names` lists the accounts this program proposes; two tests of BOOKS-PARTS-1 moved to a shard of their own, because one was over its time.
- **Controls, red and restored:** the five of slice 3; of the older ones the four whose code or cases moved (`bs1-other-than-agreed`, `-begun-over-`, `-go-on-over-`, `-put-back-over-issued-papers`); three of BOOKS-IN-1 on the file that was put together by hand.
- **Not checked:** the whole PostgreSQL suite; the other controls again; a real assistant; how long 250 accounts take to be tried before the yes; `declarations` of the preflight, red in `BOOKS-IN-1.md` for the joiner.
**Of the last must**
- **PostgreSQL, green:** `books-start-clicks` (10 parts, 2 new), `ready-set-clicks`, `-first-day`, `-back`, `-changed`, `-people`, `-page-gone`. Types and the lint of the touched files are clean.
- **Controls, red and restored:** `bs1-put-back-over-issued-papers` (new: the question back to "something stands"), and the two beside it whose code or cases moved, `bs1-begun-over-issued-papers` and `bs1-go-on-over-issued-papers`.
- **Unit and architecture:** the 5 unit files that name a set (156 parts), `general-blocks` and `refusal-words` green; `repository-hygiene` has its one red that needs a real Docker, as before. `regen-shared --check` and the manifests of the controls are clean.
- **Not run:** anything else on PostgreSQL. No migration, right or function of the database changed. Node 22.22.2.
**Of the cures of slice 2**
- **PostgreSQL, green:** `open-item-carry-in` (12 parts, 1 new), `books-start-clicks` (9, 1 new), `ready-set-clicks` (15, 1 new), `-first-day`, `-people`, `-back`, `-changed`, `-page-gone`, `ledger-books-by-hand`, `ledger-journal-core`, `delegated-ledger`, `staff-books-start`, `application-grants`, `engine-grants-explicit`, `migrations`.
- **Types and lint clean**; `db/schema.snapshot.json` made anew; 57 unit and architecture files, 1132 of 1137 parts green. Four of the five reds need a real Docker, as before. The fifth, `preflight`, was a fault of slice 2: its three new optional parts of a set had no coverage decision. They have one, and it is green (11 of 11).
- **Controls, red and restored:** six new ones (the day over a carried paper; "Go on" over issued papers; switched on without books; the day over a closed month; over a statement; what is done put away) and eight older ones whose code or cases moved (four of this packet, `ledger-put-books-started`, `ledger-books-start-locked`, and of OO-1 `oo-1-pre-seal-void` and `oo-1-pre-seal-release`).
- **Not checked:** the whole PostgreSQL suite, the other controls of OO-1, the pages in a browser, two people at the same moment on the first day, a first day taken off by the task in the real sign-in. Node 22.22.2.
**Of slice 2**
- **PostgreSQL, green:** `books-start-clicks` (7 parts, new), `ready-set-first-day` (2 tests, new), `ready-set-back`, `-changed`, `-clicks` (3 parts more), `-people`, `-page-gone`; `ledger-books-by-hand`, `ledger-journal-core`, `ledger-close`, `delegated-ledger`, `tax-settings`, `sales-tax-clicks`, `bank-reconciliation-product`, `role-shared-month`, `books-parts-three`, `books-parts-wall`, `staff-books-start`, `staff-open-kinds`, `starter-install`, `application-grants`, `engine-grants-explicit`, `migrations`.
- **Types and lint clean**; 48 unit and architecture files these lines touch are green but for the four cases below that need a real Docker. The pins of words in `company-rule` were red since slice 1: compared as text with 15749a4f5b, only this packet's own words differ, and they are taken again.
- **Controls, red and restored:** the four new ones (first day over an own entry; by the whole sum; accounts without their day; begun over issued papers), five older ones of this packet whose code or cases moved, and 15 of ACCOUNTING-1 and SALES-TAX-T1 that follow the restated functions to 0408.
- **Not checked:** the whole PostgreSQL suite, the pages in a browser, a real assistant, the hour with a person who is new to it. Node here is 22.24.0, not the pinned 22.22.2.
**Of slice 1, before:**
- **The last must and its shoulds (1, 5, 6, 7, 8, 9), PostgreSQL, green:** `ready-set-back` (7 parts), `ready-set-changed` (3), `ready-set-page-gone` (new), `ready-set-people` (5). Types and lint clean. Controls `bs1-named-inside-json` and `bs1-rights-of-before-to-write` red and restored, and again the three whose list of reds grew by the new case.
- **PostgreSQL, green, before that:** `ready-set-back` (6 parts, new: musts 1, 2 and 4), `ready-set-changed` (3 parts, new: must 3), `ready-set-clicks` (10), `ready-set-people` (5). Beside them `books-parts` (all five files), `step-buttons-clicks`, `application-grants`, `engine-grants-explicit`, `migrations`, `ledger-books-by-hand`, `staff-open-kinds`, `bill-first-today`, `file-import-rights`, `merge-records`.
- **Unit and architecture:** 28 files these lines touch, 354 of 355 parts green. Lint of the touched files and `regen-shared --check`: clean. `db/schema.snapshot.json` made anew from PostgreSQL; the other snapshot did not change.
- **Controls before that:** 13, each red and restored (`test/evidence/BOOKS-START-1.expected-red.json`). The 7 of before, and: told in another order; a taking back that never ends; taken back while used; who may learn that an account is used; the rights of today's set alone; another act in the same place.
- **One test changed its claim, by should 3:** who lacks a right was refused "Not for me"; now they can send the offer away for themselves.

**Red, and not from here:**
- The three of BOOKS-PARTS-1 (types, `link-set-later`, `staff-review-kinds`) are cured by its accepted commit. `repository-hygiene` (1) and `dependency-boundaries` (3) need real docker; not run again.

**Not checked here:** the whole PostgreSQL suite; a real assistant; a person who had not seen it before; the pages in a browser after the cures; `test-lock-observability` (part 8 is red as root and then it hangs, the same at 6d55fb11a6).

# The design

**RULE ZERO: which blocks make this, and can a company build the same without us?** One block is widened, the ready-made set (`starters`, `starter-parts.ts`). Today it holds parts of a design. It learns to hold **questions, acts of the step catalogue, and rows for a page of "Records from a file"**, to be kept half filled, to be agreed to once and to be taken back. "Start the books" is one such set, as data. A company makes its own under "New set" in Customize (new change kind `declareReadySet`, closed in the real sign-in), or copies and changes ours. The proof is a made-up set, "Open the berth yard", with a made-up part, act and type. No engine learns of a set, and no page is made by hand.

## Looked at first
- **START-1:** I use its way of going on (rights asked anew at every step, the same key, a step under way found by its receipt, a failed step let go on by a person) and nothing of its clock.
- **MOVE-IN-BOOKS-1:** I use its transfer that changes no value, so opening stock may be counted at one place and moved later; the opening papers and stock themselves are MOVE-IN-1, IMPORT-BOOKS-1 and FIRST-STOCK-1.
- There already: Set books start, Put account, Set up stock accounting, open papers of the start day, opening count, Sales tax page, the parts. Missing: a set that asks and acts, somewhere to keep it, the typed start balances (BOOKS-IN-1 brings them), tax proposals anybody can read.

## For the owner: new functions and rights (none taken as given; all closed in the real sign-in)
| Function | Login | Reads or writes | What it asks inside | In plain words |
|---|---|---|---|---|
| `ready_set_read` | north_star_runtime | reads | a person of that company. With every right the set's acts need: all of it. With only some of them: which rights are missing and that somebody began, **no answers and no amounts**. With none: nothing | What was answered, by whom, what is done; or what you lack |
| `ready_set_keep` | same | writes | the same, and the revision that was read | Keeps the answers, or "Not for me" for this person |
| `ready_set_go` | same | writes | every right; never an AI, automation or robot | Keeps the one yes, and lets a step through only for who gave it. A step counts as done by the receipt of its act, never by our word |
| `published_start_rows` | same | reads | a signed-in person; holds no company's data | Accounts to start with and published tax rows of a place, each with address and day |

**Said anew, same callers:** `ledger_set_books_start` (see Undo). **New place that hands the ledger a person's yes:** the runner of a set, for the steps that yes covered. No new role, right, login or kind of account.
**Stored (0438):** `ready_sets` (company, set, answers, revision, state, digest of the yes, who, when) and `ready_set_steps` (step, what it was to do, receipt, outcome); append-only once agreed, row security forced, no table grant. `tax_starter_rates` gets the address of the official page and the day it was read; a row without both is never shown.

**For the owner to say yes to, beside the table:** the runner hands the books one yes for several steps, only while a person who holds each right presses. The first day may be moved or taken off while nothing but openings and their exact opposites stands there, each day at 0.00, never once stock has moved. Papers issued before the books enter them at what is still open. Taking back leaves: entries with their opposites, the empty invoice type, customers and suppliers, confirmed rates, and the stock accounts with all that must stay with them.

## What a person sees
1. **The offer.** One line on Today, in the words of the set, with "Start" and "Not for me". WHEN a set is offered is data of the set: a source of the catalogue that has no row for this company. Today names no set, and a company's own is offered the same way. Who holds only some of the rights sees the line too, with the sentence which are missing. A company that has issued papers is not offered the start until `adopt` is built (must 1), and is told why. After "Not for me" the set still stands among the ready-made sets, where anybody looks for it.
2. **Six questions, one form** (BUTTON-FORMS-1, with the lists, days and ticks of BOOKS-EASE-1). All can be left for later:
   country and province; first day (the first of this month stands there) and currency; bank accounts and cards, each a name and what it holds or owes; who owes us and whom we owe; stock, yes or no; "Do you charge sales tax?" with the number and its first day; old books: a file, or none.
3. **By talking** the assistant fills the same answers with one general tool, "answer a set", and reads the same review back. It cannot say yes: it gives the link, a person reads and presses. The questions come in its second step, so its first call grows by nothing.
4. **The proposal**, whole, on one page: parts and the page they go on; an invoice type if the company has none; every account with number, name and kind; taxes; opening papers, stock and balances with their sums; what cannot be undone. Each row can be changed or unticked. Unticking what something else needs is refused by name. What the assistant filled in is marked. "Your year begins in January" stands there, with whom to ask if that is wrong.
5. **One yes.** It is bound to a digest of all of it. Then "Step 4 of 7: accounts", and what is left to do: "Confirm the taxes".

**Accounts.** The rows of the starter for that place are shown and put in one by one by "Put account", so what is unticked never exists. A second bank gets the next free number. A card is an "Other current liability"; BANK-LINES-1 already lets such an account have statement lines. A country without rows: from the old file, or typed; none is made up.

## The steps after the yes
1 the design change, by the ordinary way of a release (a company that wants a second person's approval waits for it here) · 2 first day · 3 accounts · 4 stock accounts · 5 opening stock · 6 open papers · 7 balances of the day before.
- Each step is the act that is there, with its own right, review and single-use grant, in its own transaction (the ledger takes one opening entry in each). What each step will post is worked out before the yes, by account, side and amount, and stands in the digest. Before each write the engine's own review must say exactly that, with no line, account or warning more. If not, it stops and shows both; the person changes that step and says yes to what is left, or takes all of it back.
- **Not one transaction, and said so.** Everything that can be known before is checked before the yes. Whoever may not do one of the steps is told before it, with the name of the right.
- Cut off, a restart, two presses: a step's key comes from the set and its number; "Go on" does what is left. The right is asked again each time. A design that changes on the way: what is done stands; the rest is drawn up and asked anew.
- **Two people:** one open set for a company. The second reads "Kim began this on 4 January", reads the whole and gives an own yes to what is left: from then on the writes go by their name and rights; a save over a newer revision is refused and shows what changed.

## Tax: proposed, never charged by itself
- A proposal is a row of the program: name, rate, share claimed back, from which day, the official page, "read on 4 January 2027", "confirm with your accountant". The program calls nobody outside. No row for a place: "We have no published page for this place. Enter what your accountant gives you."
- The four rows in 0072 name a law but no page. The builder reads the official page for every province and writes address and day; a rate that is not found there gets no row.
- The one yes does **not** put a rate in the tax catalogue. It turns tax on for the invoice type and names the code. The code is not in the catalogue, so the database refuses the invoice as it does today (`tax.codeUnavailable`): no new wall. The sentence is new: "Tax A 10 % is proposed, not confirmed. Ask your accountant, then somebody who sets up accounts for all your companies presses 'Confirm proposed taxes'. Nothing was issued."
- **"Confirm proposed taxes"** is an act of the catalogue, and "Taxes not confirmed yet" a source; the set places both. The act goes through `tax_review` and `tax_confirm`, one tax after the other, with the account of each. Rates are shared by all companies of a customer: that is said, and one already confirmed there is shown with who and when. "No, we charge none": tax is not turned on, and no treatment is written anywhere.

- "Confirm proposed taxes" also enters the tax number with its first day, by its own right. The share claimed back needs a page and day of its own, or stays empty. A code confirmed already for another own company at another rate is shown before the yes and never replaced. Not answered is not "no": "Your invoices carry no tax until you answer this." Open drafts that tax will stop are counted before the yes.

## No amount twice, none missing (must 1)
- **The file wins.** With a file every amount comes from it; what was typed is only compared, and a difference is shown before the yes.
- **Without a file** I hand over the typed accounts, the sums of the papers and stock of this same proposal, and the rest on "Opening balance equity" as a row the person sees. BOOKS-IN-1 step 3 takes that form; it stands in both designs.
- **Papers issued here before the books:** dated before the first day and still open, they come in as themselves (`open_item_carry_in`, mode `adopt`). Dated on or after it, they are named with their sum, and the first day is chosen so that there are none, or they are voided and issued anew first. Until that is built the set is not offered to such a company.
- With opening amounts the first day is not later than tomorrow.

## Handed over to BOOKS-IN-1, and taken back
| I hand over | I take |
|---|---|
| company, first day, currency; the file; for its four pages the columns the person agreed to | accounts found, with a kind proposed; sums of papers and balances; refusals by row; one press that takes each back |

I call its steps 1 to 3 and, if wished, 4 (history), each callable by itself. Typed balances go through the same step 3 as rows. I read no file and post no balance myself. Without a file the rest stands on "Opening balance equity", and it is said that the accountant divides it.

## Undo
- **"Take back the start"**, one yes, last step first: balances and papers by their exact opposite, the opening count by its reversal, accounts out of use, parts off. Possible until the first entry that the start did not make; then: "Invoice INV-1 of 4 January is in the books. From now on each thing is changed by its own button."
- **First day and accounts go together (must 2).** The undo takes the first day off, and then the accounts go out of use: the company issues again as before. Once stock accounts are chosen the first day has to stay, and all accounts of the start stay in use with it; that is said before the first yes.
- Each step of the undo asks again under the lock of the company's row. An entry of the company in between: it stops, says which, and offers to put back what it had taken back. It takes out only what the start made and nobody has changed or used since; the rest stays, by name and with the reason.
- **The first day may move or go** when, under that lock, every entry is of the opening kind, every single day comes to 0.00 for each account and currency, nothing is closed and no bank statement is started. Never once a stock movement exists.
- **What stays, said before the first yes:** the entries and their opposites, the invoice type (empty), confirmed rates, and the two stock accounts, which can never be changed. Stock is therefore not ticked by itself.

## Figures the tests are held to (invented rates: A 10 %, B 4 %)
| | |
|---|---|
| Start | Bank 5,000.00; card owes 320.00; customers 1,200.00 and 300.00; supplier 450.00; stock 10 at 12.50 = 125.00. Assets 6,625.00, debts 770.00, opening equity 5,855.00 |
| First invoice | 99.99, A 10.00, B 4.00: 113.99; refused before the taxes are confirmed; receivable then 1,613.99 |
| First bank line | statement 5,000.00 to 4,995.50, fee 4.50 booked: bank 4,995.50 |

**Done when** (`books-start-clicks`, `books-start-talk`): from nothing to there by clicking, and once more with a scripted model; all entries equal but for their IDs. The hour is measured by the clicks and the waiting; a person the owner names does it once. From a file: every account equals the old list to the cent. Also: left on one day and gone on with the next; taken back, another first day, started again; "Not for me"; a second company sees nothing; the made-up set.
**Controls:** a yes to other figures; a step twice; an AI that says yes; another company's set; a tax charged unconfirmed; an undo after the first own entry; a first day moved while an entry stands.

## Slices, and what each waits for
1 the set that asks, is kept, acts and is taken back, on the made-up set (BOOKS-PARTS-1); acts that may stand in a set say so themselves in the catalogue, with how they are taken back, and are the first day and the account · 2 "Start the books" without a file, and the taxes (BOOKS-EASE-1; FIRST-STOCK-1 with the owner's yes, else no stock question) · 3 old books and typed balances (BOOKS-IN-1 part 2) · 4 the talk (AI-JOIN-1).
**Into slice 2, from the read of slice 1:** (should 4) once all is done, a set of a company's own offers "Begin again"; one with a first day does not, and says so. (should 6) a rehearsal goes on from the step that goes another way, by a savepoint, in place of beginning again; one set of 100 rows is measured and written down, and one that ran out of time says that, not "somebody else is working". (should 11) a row that is done and then changed in the answers says that the change does nothing.
**Left out:** several currencies, filing tax, history before the year, a set across several companies.
