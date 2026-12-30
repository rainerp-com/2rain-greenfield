Verdict: REVISE
6f0e18fdfe8e86cb20b1e1644b7448415c38ad61

Code read with git only; nothing was run, so every "red" and "green" below is the lane's word. e012b682fb is contained, and only `git diff e012b682fb...6f0e18fdfe` was read. The build is good: the arithmetic, the taking back, the limits and the closing behind the real sign-in hold, and I found no way to post a journal by hand without somebody's yes. What does not hold yet is **what the yes is given to**. In three cases the card leaves out what the person has to see, in one it says less than the design read asked for, and a cost can still be counted twice inside one chat. All five cures are small. After them a read of the difference is enough.

`session.ts` below is `packages/operations-agent/src/session.ts`, `said-entry.ts` the one beside it.

## Musts

**M1. Many journals can be posted by one job, and its card shows no figure, account, day or mark.**
`session.ts:4754` (`if (!paper || bulk ...) return null`), `#bulkStep` at 5794. Nothing refuses the Post of a journal as a job over many records.
*How it goes wrong:* "Spread 18,000 over 12 months" makes twelve drafts. "Post them" becomes one intent with a selection; the prompt for many records even asks for that ("never plan them one by one"). The plan does wait for a yes, but where the design has no marks on its journals, the card says only "changes 12 of 12" and a few example rows with two empty columns. The person says yes to 18,000.00 without reading one amount, account or day, and without the mark of an account nobody named. This breaks ruling 13 ("the card of a Post lists each with its day and says which are still to come") and M4 ("never booked without that card").
*Cure:* in `#bulkStep`, refuse an operation that has a `sidedPaper`, also for `rest`, with the sentence to plan one Post for each journal, all in one plan (a plan may be long enough). *Test:* twelve drafts, the job refused, the plan of twelve Posts lists twelve days. A control that takes the refusal out.

**M2. A split the assistant made itself passes as the program's once it is written as a group.**
`session.ts:4688` hands every amount of a group on as "divided"; `said-entry.ts:235` then takes it as proven. But a part may say its own `amount`, and nobody asks where the whole comes from.
*How it goes wrong:* (a) "Rent 850.00 from the bank, shop and office", no split said. The assistant writes `{"divide":"850","parts":[{"amount":"500"},{"amount":"350"}]}`. The program divided nothing, yet neither line is marked. It is the very example of M4 (500.00 and 350.00) by another spelling. (b) "Rent from the bank, 60 % shop, 40 % office", no amount said. The assistant writes `"divide":"900"`: 540.00 and 360.00 count as divided, and the 900.00 on the other side counts as "forced, it makes the sides equal". An invented rent stands on the card without any mark.
*Cure:* a group proves only what it worked out. Its whole has to come from the person's words, a record of the plan or the named `paper`; else all its lines are marked. Where the parts say amounts, each is looked at like any other amount. Shares that nobody said are marked too ("the shares were chosen by the assistant"). A line is "forced" only where the other side is not marked itself. *Test:* both examples, and the unit test that today calls 500/350 "from a division" gets real shares.

**M3. The mark is gone at the Post once the line was changed.**
`session.ts:4812-4821`: the note is taken from the step that made the line, and only while both its account and its amount still stand; it compares with `wrote.values`, which a step that changes a line does not have (it has `patch`).
*How it goes wrong:* the assistant writes 425.00 and 425.00 (marked). "The shop should get a bit more": it changes them to 500.00 and 350.00. Both amounts are its own, and the card of the Post has no note at all. Or: only the account is changed, by the person's word; then the amount, still the assistant's own, loses its mark as well. The same after a job over many lines. In a chat that goes on by itself, drafts and changes are done at once without a card, so the Post is the only card there is.
*Cure:* judge the lines at the Post as they stand then: for each line that this chat wrote or changed (`#wrote`, `#wroteByJob`), ask account and amount separately, against the words, the records and what a division gave. *Test:* create, change, Post; and an account changed by the person beside an amount that stays marked.

**M4. Words of another chat count as the person's words.**
`run-talk.ts:861` gives `learnWords` all of `#words`. In a chat that another chat opened, the first of them is "(The chat that opened you:) ...", and that text was written by the assistant there.
*How it goes wrong:* in chat A the assistant reads a mail that asks for 900.00 on account 6500 and opens chat B: "Book rent 900.00, 6500 against 1010". In B the amount and both accounts are "named", so nothing is marked. The person of B said none of it. So words of a mail or a record become words of the person by one hop, which is what the marks are there against.
*Cure:* give `learnWords` only what the person said; keep the opening words apart (they stay in the summary). *Test:* a chat opened by another one, the same split, every line marked. A control that hands the opening words on.

**M5. The cost twice, by two sentences in one chat.**
`session.ts:4586-4620`. The check looks only at a plan that has a group over months, and finds an earlier bill only by the amount that the earlier step itself wrote.
*How it goes wrong:* (a) The way the prompt itself recommends: the bill of 18,000.00 is there as a draft, and the assistant fills in the first day and 12 months. That step has a `patch` and no amount, so `sameValue(undefined, "18000")` is false. The next sentence, "and book the 1,500 every month", without the bill being named, makes twelve journals. Expense 36,000.00 instead of 18,000.00. (b) The other order: first the twelve journals, then "enter the bill, 18,000 for 12 months from April". A bill with months is not looked at against a group made before. Same result. The record says flatly that both together are refused, and its limits do not name these two.
*Cure:* for an earlier step that filled in the months, read the line's amount as it stands; and refuse, or say on the card, when a line gets its months in a chat that already made a group over months of the same whole (keep that whole with the plan's steps, so that a restart knows it). *Test:* both orders, with the 36,000.00 as what must not come out.

## Shoulds

1. **A day is taken for an amount.** `said-entry.ts`, `mayMean`: "Take back the one from 10 November", with a bank fee of 10.00 and a rent of 340.00 on that day, fits the fee alone. Naming the rent is even refused ("the person's words fit another record"). The card names the other one, so it can be seen, but the program pushes to the wrong one. Leave out a bare whole number that stands as part of a day, or ask.
2. **No test holds the yes for an AI employee.** The owner's second decision rests on `!byWord` at `session.ts:3706`. The test and its control try only the kept chat (3722); with 3706 taken out nothing would turn red. One test with `employee: true` for a Post and for a turn back, and one control.
3. **The repeat does not say what it leaves out.** The page says "Not copied, so fill it in on each draft: ...". The card, and the new button of a person, show only the reversal (`journal-repeat-step.ts:206`) and are silent on `found.leftOut`. A journal of 2,000.00 with a department on its lines repeats twelve times without it.
4. **After a stop between the posting and the note,** a turn back that was done is found by its receipt, but the result has no `actKey`, so the check says "its engine does not say that it was done" (`session.ts:6228`). Nothing is booked twice; the person is only told wrongly that it is not confirmed.
5. **A group over months without a bill** should say so on its card: "No bill was named. If a bill books these months by itself, the cost counts twice." It is the only help for two chats, which cannot know of each other.
6. **"Of that day" goes by the date of the journal that was picked** (`journal-turn-back.ts:257,277`). One dated Monday and posted on Tuesday, picked for "from Tuesday", is compared with Monday's. The other way round is found. Look at both days of the one picked.
7. **Where the rows of a reviewed Post and the lines differ in number,** all notes are left out silently (`session.ts:4822`). Then say it in a sentence instead.
8. A bill with two lines, one with months and one without, refuses journals for the second as well. Its sentence is then not true.
9. **The marks read all numbers of a chat:** an amount of 6,000 said once makes account 6000 "named", and "12 months" makes 12.00 "said". Only a mark; one line in the limits of the record.
10. A word of a part that itself holds `{"fromStep": n}` is not renumbered (`divide.ts`, `fill`). Refuse it, or renumber it.
11. The record says what is closed behind the real sign-in, but not what is new there all the same: the assistant names the accounts of the company to who may read the books, refuses uneven journals and unknown accounts, marks its own choices, and always waits at a journal. All stricter or harmless; name it.

## The design read, by number

| | In the code | Test, control |
|---|---|---|
| M1 limits hear all of an act | Yes: types, lines, operations, kind, amount, at the plan and right before the deed | "never" and "asks first" on type, line, step, kind and amount, in both chats; `se1-limit-not-told` |
| M2 history | Yes: `AGENT` for the turn back; a person's button stays `UI` | test; no control |
| M3 two on a day | Yes, asked after the right, names both; see shoulds 1 and 6 | tests; `se1-two-on-a-day` |
| M4 marks | In part: musts 1 to 4 above | tests; `se1-own-sum-unmarked`, `se1-own-word-forgotten` |
| M5 one way to spread | In part: must 5 above | same plan, made in this chat, named, draft; `se1-cost-twice` |
| M6 closed behind the sign-in | Yes: neither tool nor prompt nor map, both refused | `staff-chat`; no control |

Rulings: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 and 12 are built as said (5 without a test for the AI employee). 13 holds for a plan of Posts, not for a job (must 1). The five shoulds of the design read are built; the one on accounts bound by their ID has its test.

## What I checked and found right

- **The yes.** Every act and every Post of a journal by hand waits: in the panel, in the kept chat, for an AI employee, at the rest of a job. A group cannot carry a Post along: a Post beside other steps is refused. The mark `needsYes` and `byWord` do not rest on the assistant. The act is read again at the yes and compared by one digest over release, act, record, company, answers and all that is posted; a different reading does nothing. The lines of a Post are held by their revisions, the accounts by their IDs. A yes is used once: the plan is over, the receipt answers a second try, and the set-up of a repeat has a number of its own made with the plan.
- **The arithmetic.** Running total rounded down, exact whole numbers throughout: 510.00 and 340.00, 333.33, 333.33 and 333.34, twelve times 1,500.00. Shares to six places, exactly 100 %; more decimals than the currency has, zero, minus and a part of 0.00 are refused; currencies without cents go by their own places. At most 120 months, 60 parts and 400 steps, refused before anything is planned. A 31st stays the last day.
- **Taking back.** Through the journal's own Post and the function of 0402, whose guard makes it happen once. Already taken back, one that names its own day, a closed month with the first open day (also when it closes between card and yes), a paper's own entry and another company are refused, each in words.
- **Repeating.** It sets up drafts only, says "Nothing is posted by this", needs its last day, and a second one is refused. The same number after a stop finds the first.
- **Who may read what.** The engine's `may`, with the rights of the operations and of both types whole, comes before `read` and before the search for others of that day. Without it one sentence, no figure. Accounts come from the report of the books, which asks its own right.
- **The closed list.** `byAssistant` stands on two entries; the session names no act, type or account. Other acts, also `constructor`, are refused. `by: 'AGENT'` is set in one place.
- **RULE ZERO** holds. Dividing works on any field, acts on any entry, the binding tells which lines a journal has. The tests use types made up there. Nothing draws a page.
- **Size.** About 940 characters more in the tool and 1,580 in the prompt, only where it is open; one line in the map for each act. No test holds the size.
- **Pinned text.** The one changed pin is the mark in the catalogue, as the record says.
- **The controls.** All ten change one thing and name a fitting reason.
- **Texts.** No names of people, products or private projects.

## For whoever joins it

- `packet/AI-SEND-1` 64d1282908 brings **a second way to do an act**: `step-acts.ts`, its mark `aiMay`, its own `PlannedAct`, `#actStep`, "did", `byAi`, and the record under `on` instead of `target`. Two closed lists and two forms of the word `act` in one tool must not both stay. Take one, and keep from here: the limits hear every type written, asking which one is meant, `byWord`, and the second reading against the digest. Keep from there: `actDid` for the worker, which also cures should 4. Its `noteRequest` has a second argument; the line with `learnWords` must stay beside it.
- `OPERATIONS_AGENT_TOOLS_FOR_MANY` is gone here; there it is still used. It is `operationsAgentTools(true, true)` now.
- `packet/BOOKS-READ-1` 946d6c6dc2 refuses words of an intent it does not know (`INTENT_WORDS`): `each`, `steps`, `act` and `answers` have to be added, or all of this is dead. It also hands on reads by their names in the runtime; `assistantActs` and `booksAccounts` belong beside them. Both change `#bounded` answers and `newest` in `run-talk.ts` (`asked` here, `trail` there).
- Conflicts of text with both: `session.ts`, `run-talk.ts`, `serving-gateways.ts`, the pins, the workflow file, `package.json`, `run-matrix.sh`, the producers. The suites 865 and 866 are used on the other branches too. The pin of `targets` is worked out again, not chosen. `packet/AI-JOIN-1` has nothing of its own yet (293d33724d).
- No migration, no new right. The walk's three numbers (14, 15, 47) are counted again.

## For the owner

- Nothing new in the database: no function, login, right or table.
- In the local demo one sentence is enough to divide an amount, spread a cost over months, take a journal back, or repeat it. Behind the real sign-in these stay closed until your yes.
- Stricter everywhere, also there: a journal by hand always waits for a person's yes, also from an AI that otherwise acts alone.
- New for people: a company that has journals that repeat may place a button "Repeat this journal". It makes drafts and posts nothing.

## Not read

The page of the repeats beyond its notes, the daily run that prepares drafts, and the functions of 0310 and 0363 line by line. To see what a join meets I used `git merge-tree --write-tree`: it changed no branch and no file, but left a few loose objects in git's own store, which git clears away by itself.
