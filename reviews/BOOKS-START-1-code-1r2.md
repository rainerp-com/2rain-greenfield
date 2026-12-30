Verdict: REVISE
f17b3c483daf1fd7ad824ab74a85ec4e452e7b20

Second code read of BOOKS-START-1 slice 1, from git only: the difference from d713bc26d7 and what it touches. Nothing was run; what is said follows from the text of the code. Three of the four musts are cured. The fourth is cured for everything that names an account by a key, and not for the two places that name it inside a JSON column. That is the one must left. It is small and needs no further new function, table or right.

## The one must

**1. An account that a repeating journal or a chosen cost way names still counts as "not used", and is switched off.**
`db/migrations/0408_ready_sets.sql:239-261` (`ledger_account_used`), test `test/postgres/ready-set-back.test.ts:220-243`.
- The function looks for uses by the foreign keys to `ledger_accounts`. Two settings of the books name an account without a key, inside JSON:
  - `platform.ledger_journal_repeats.journal` (0310:8): `lines[].account` is the account's NUMBER.
  - `platform.cost_ways.lines` (0406:321): `account` and `waits` are the account's ID as text.
- How it goes wrong, first place: the set makes 6100 Rent. The bookkeeper sets up a repeating journal on 6100 that begins next month; nothing is booked yet. "Take it back" says nothing about 6100 and switches it off. From next month on every draft of that journal is refused (`ledger.repeatAccount`, 0363:260), also the one the daily run prepares.
- How it goes wrong, second place: the set makes the account that costs wait on, or the wage account. The company chooses it for what it makes, and nothing is booked yet. Taken back, it goes off, and the next finish or "put on the waiting account" is refused (`ledger.accountInactive`).
- That is the harm must 4 named: the setting stays, and whatever books by it is refused from then on. The migration says "anything else of the books names it", and the record says "a new table that names one counts by itself". Both are not so for JSON. The test that claims "every column that names an account is asked" looks only at columns of type `uuid` with "account" in their name, so it cannot see these two.
- Cure: in `ledger_account_used`, before the end, two more questions, each with the answer 'setting':
  - a repeating journal of this company whose version in force, or one that begins later, has a line with this number (a stopped one does not count);
  - a cost way of this company in force, or one that begins later, whose line has this ID as `account` or `waits`.
- Tests: 1440 named by a repeating journal stays, 1450 chosen as the account costs wait on stays, each with the reason; a repeating journal that was stopped does not hold its account. Widen the list test to `jsonb` and `text` columns: every such column of the books' tables stands in a list with one word on why it names no account, so that the next one fails the test. One control that takes the two questions out.
- Say in the record that the function knows these two by name, and why.

## The four musts of the first read

1. **Taking back that stopped: cured.** `ready_set_standing` tells a taking back from its end (0408:93-100), `back` compares in one way for both states (0408:225-229), and `backOf` turns the list once. The test goes red without it. The control turns red because 1210 and 1220 then stand the wrong way round, which is its own reason; the five other reds only follow from the set that was not finished.
2. **Taking back that is finished but not ended: cured.** `ready_set_now` leaves out a run in `back` with nothing left to go; the second write and the state `ended` are gone. The test loses the answer of a COMMIT that is on disk. The control is red for its own reason.
3. **A set changed after the yes: cured.** Every step keeps `p` and `r`, every version keeps `needs`, and the database asks both, for reading and for writing. The act is part of the step's key. Acts to take back come from what was done. Test and both controls hold. The control for the rights breaks only `ready_set_read`; the same line in `ready_set_enter` (0408:160) has a test through the pages but no control (should 6).
4. **What is in use by now: cured for an entry, the account map, and everything with a key; not for the must above.** Asked before the yes and again at the step. The act says it, its engine answers, the runner knows no act. The control is red for its own reason.

## The shoulds that were taken

1, 2, 3, 5, 7, 8, 9, 10 and 12 are in the code. 1: `is_not_a_person`, with the AI and the robot each tested. 2: the mark stands only on the answer to a yes or "Go on". 3: one right is enough for "Not for me", and it tells nothing. 5: compared before the step; no test, and the record says so. 7: asked once. 8: with the others that are closed. 9: 4,000,000 characters. 10: refused in words. 12: the sentences are gone. 4, 6 and 11 stand in slice 2 as written.

## Shoulds

1. **"Under the lock every use of it takes" is not so for all (0408:239).** A posting, the account map and the stock accounts take the account's row, so they wait. The accounts of fixed assets (`fixed_asset_account`), the cost ways and the repeating journal only read that it is active. One of these saved in the same moment as the step can still name an account that is off a moment later. The window is very short and the refusal after it says what is wrong. Correct the sentence now. Closing it means FOR SHARE in functions of others: slice 2 or their owner.
2. **Reading what taking back does can now be slow (slice 2, with the old should 6).** Every account that stays begins the whole rehearsal again. Before, that was rare. Now, for a company that has worked for a month, most accounts are in use. Fifty of a hundred in use are fifty rehearsals, for the reading and once more at the yes. The rows stay locked meanwhile, and postings on them wait. Go on by a savepoint, or ask `usedBy` for all of them first in one go. This has to be done before a set of ours is offered, not after.
3. **A lost answer to the COMMIT of the yes itself still ends in a fault page** (`ready-set-run.ts:1100-1101`, and 1061 for "Save for later"): `saidBy` knows only the refusals of the database. Nothing is done twice; whoever opens the page again sees the yes and "Go on". Say "not known yet" there too. Slice 2.
4. **After a lost answer the page says "Go on" finds out, and has no such button,** only "Look at it again". If it was the last step of a taking back, that link opens an empty form and nobody says that it was taken back. If the set was taken off meanwhile, "Go on" answers "not found" (`ready-set-run.ts:440`, 1118). Put the button there, or say "Look at it again". Slice 2.
5. **`ledger_account_used` counts on every such table having the columns `tenant_id`, `environment_id` and `company_id`, and on a key to `account_id`.** All 26 of today have them. One table with other names would stop every taking back with a database fault; a key to the number would be passed over in silence. Take all four columns from the key itself, or let the test say what a new key needs.
6. A control for the line of `ready_set_enter` that asks the rights of before, with a test that calls `ready_set_go` directly with fewer rights.
7. An open paper or journal draft that names the account by its number is not looked at. It is refused at its own yes, by name, and a person can choose another account. Say so on the page of taking back, or in the record.
8. Line 11 of the migration still says that `ready_set_go` "ends", and `ready-set-people` still says "an end while all stands". There is no such verb any more.
9. The path "No page of this app has ... any more, which would take it back" has no test.

## The questions, answered

**(1) `ledger_account_used`.** Only `north_star_runtime` may call it. It is SECURITY DEFINER with `search_path=pg_catalog,pg_temp`; customer and environment come from the trusted settings, the company is said by the caller. Inside it asks `books_configure` for that company, the same right the act itself asks, so nobody who could not do the act learns anything. It gives no amount. Another company's account is not found.
- *Can it miss a use:* yes, the two in the must. Otherwise no: all 26 keys to the account have four columns in the same order and the same names, no table is a partition, and `stock_accounting_companies` counts by way of `ledger_origin_accounts`. The owner of the function is the owner of all these tables, as for every such function here.
- *The five columns without a key:* rightly left out. They say what the map was before, or come from a line that already stands on the account.
- *A table name:* it cannot be turned. The names come from the catalogue, quoted, and only the owner of the migrations can make a key to this table.
- *Cost:* the look at the entries uses `ledger_lines_account` and ends there for every account that has one. Only an account without an entry goes through the other tables, some without an index for it; those are small beside the entries.
- *Between the look and the switching off:* the act takes the account's row FOR UPDATE first and the look comes after, in read committed. A posting under way is waited for and then seen; one that begins later finds the account off. See should 1 for the rest.

**(2) A run with nothing left to go counts as ended.** What stays stands in the plan with its reason, and that plan was read before the yes; so nothing stands that nobody was told of. Two runs cannot be open at once: a new one is made only under the lock, after a fresh look. An ended one cannot come alive again: no version can be added to it, and no code deletes a receipt.

**(3) Who may read an old run:** who holds every right of the set of today AND every right kept with the last version. There are no old rows without them, for the table is new and the column may not be empty; a yes whose step names no right is refused. A caller that sends fewer rights still meets those of the version. Taking the page of an act off does not take its right away, so nobody is locked out by that.

**(4) Step by place and act.** The same act twice: two places, two keys. Another order made by the form: new keys; what was done stands above as "Done", and the acts are proposed again, read before the yes, and refused where they are there already. Taken out and put back: the same key, "Done". The same act at the same place with other fixed values: "Done" with the old values, shown; that is the old should 11.

**(5) A lost answer:** nothing is done twice. "Go on" waits for the lock, finds the receipt and goes on behind it. Also when the lost COMMIT is still under way.

**(6) Locks:** first the set, then the release and the company, then the account. `ledger_account_used` takes only the row the act holds already. No new order, no advisory lock beside the one of before, and that one runs with the rights of the functions' owner: no new line in `lock-rights.txt`.

**(7) The page:** after a visit it waits for a press, tested by the page and by a click test. Every new word goes through the escaping, also the names of accounts in the reasons.

**(8) Tests elsewhere:** none still says the old thing. The error in types in `test/unit/placed-things.test.ts` is cured on `packet/BOOKS-PARTS-1` (0030732bfd: `String(domainTag)`), not on this branch: types are red here until that is joined.

**(9) Texts:** no names of people, other products or private projects.

**RULE ZERO holds.** The runner, the page and the database know no set, act or type by name. The new question is asked by the act's own entry and answered by its engine.

## For the joiner

- **BOOKS-PARTS-1 goes in first at its newest head, 0030732bfd.** The last read that accepted it was at 6d55fb11a6. Since then two of its commits change product code (`customize-screen.ts`, `declare-engine-part.ts`, `part-clock-due.ts`); that needs its own short read.
- **Number:** 0408 is taken on main (up to 0412), batch 290 has 0413 to 0415, batch 291 has 0416 to 0419. 0420 is the first free one as I write. The branch cannot carry it itself, because numbers may leave no gap; `scripts/renumber-migrations.mjs` does it. The file name also stands in nine controls of `test/evidence/BOOKS-START-1.expected-red.json`, and the number in a comment of `ready-set-words.ts`.
- **`CLASSIFIED`:** this packet now adds 9 (5 before, 4 with the cures), not 5. Tables: 4, as before.
- **On the joined tree, ask once more** whether a batch brought a JSON or text column that names an account. I saw no new key to accounts and no such column in 0413 to 0419.
- `schema.snapshot.json`, `ci.yml` and the shard lists are made anew, never merged. The rest of the list in the first report still holds.

## For the owner: what is new since the first read

- **One more function, for the login `north_star_runtime` only: `ledger_account_used`.** It tells who may set up a company's accounts whether the books use one by now: an entry stands on it, a setting names it, or nothing does. No amount, and it changes nothing. With it there are four functions; the three others and the four tables are as in the first report.
- `ready_set_read` and `ready_set_go` ask more than before: also the rights of what was done earlier.
- `ready_set_keep` asks less for one thing only: "Not for me" needs one of the rights, not all.
- Inside the database there are seven helpers now, not six; no login may call them. The record does not name them; one line is enough.
- No new right, role, login or kind of account. All of it stays closed in the real sign-in.
