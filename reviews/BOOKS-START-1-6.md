Verdict: ACCEPT
237e144c6a3277b7e5522ce26eb7e83445feaecf

Read with git only: the difference `7f7b585996..237e144c6a`, two commits, nothing merged in between. Nothing was run. RULE ZERO holds: the runner hands over the ID of its run and nothing else; it still knows no set, type, page or act by name.

## Musts
None.

## The cures
- **Must 1, entries that the set brought in.** Cured in the function, not only in the sentence. `ready_set_brought` goes from every agreed version of a run to the jobs begun under its keys, and so to every record they made, also of a list that went back already. `ledger_start_rests` leaves out what belongs to this run, with its opposites; of another run only what was turned back.
  - A paper that was carried in is not left out: whatever is booked on it beside its opening still holds the set. A journal by hand, an own invoice and an own reversal hold as before.
  - It holds over time too. When a job's values are emptied after its days, its rows and record IDs stay, so an old run does not turn into "the company's own" later.
  - All five acts that may bring a list in fit: balances, old books and open papers are openings, accounts make no entry, and journals carry the ID of their row's record.
- **Where the first day goes too**, nothing changed: the question with no run asks `ledger_start_held` as before, and that function is letter for letter the text of `dfbbec0069`. `ledger_set_books_start` gives the same answers.
- **Must 2, who may ask.** Who may not set up the books must have brought a list in, in that very run and in that company. With no run given they are refused, because nothing equals an empty run. The record's sentence to the owner now says exactly this.
- **Should 1.** The number of rows done is no longer asked, so who brought a list of which all was there already gets a sentence. No test; the record says so.
- **Should 2.** Point 3 of the owner's list is right now.
- **Who brought nothing.** A person whose lists are all somebody else's is stopped by the list itself before this question is asked, so the narrower right makes no new fault.

## Tests and controls
- `ready-set-lists-entries` uses a set made up in the test: entries alone, entries with balances in a later run, and both beside an own invoice of 99.99, where only that one entry is named. It checks the sums to the cent, before and after.
- `ready-set-lists-only` gives a finished job of no set to another person and refuses them with and without a run.
- The new control and the three whose text moved name live text, and what they turn red fits their claims, by reading.
- `ci.yml` only shares the suites out anew: the same 933 numbers, each once.

## Shoulds
None that has to be done before the join.

## For the owner
From the migration to the list: new since the last read is one inside function, `ready_set_brought`, closed to every login. `ledger_start_rests` takes the run in place of a yes or no; it only reads, and is now told to fewer people than before. No table, right, role or login. The list in the record is complete. These points still wait for the owner's yes, which this read does not give.

One thing to know, not a fault: entries that ANOTHER set brought in and that still stand hold this one, and are named by number and day. That other set goes back first.

## For the joiner
`0466_ready_set_lists.sql` is provisional and stays behind whatever states `ledger_set_books_start`, `ready_set_step_done` or `opening_bills_read`. Suites 930 to 933 are provisional too.

## What I could not check
That the tests are green and the controls red is the record's word.
