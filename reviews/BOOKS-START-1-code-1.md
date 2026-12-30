Verdict: REVISE
d713bc26d7242c215aee21b88bc6976080097ac1

Code read of BOOKS-START-1 slice 1, from git only, against 6d55fb11a6 (contained). Nothing was run: what is said here follows from the text of the code, not from a test. The core is right: one yes, only its next step, done once, told by the receipt of the act. The four musts are all about taking back and about a set that changes after the yes. None needs a new function, table or right.

## Musts

**1. A taking back that stopped halfway can never be read and agreed to again while two or more things still stand.**
`db/migrations/0408_ready_sets.sql:203-206`, `packages/canonical-model/src/ready-set.ts:287`, `packages/postgres-provider/src/ready-set-run.ts:730`.
- A done A, B, C. The plan of taking back is C, B, A. C is taken back, then B stops, because somebody renamed it. `ready_set_standing` now answers in the order of that plan: B, A. `backOf` turns every list round, so the new plan is A, B. The database wants B, A, and refuses with `readySet.changed`.
- The person presses "Read again what is left to take back", reads it, says yes, and is told "Somebody went on with this since you looked", every time. "Try this step again" stops again as well. The same for a second person who wants to finish the taking back of the first. Only putting everything back is left. The order shown is wrong too: first made, first gone.
- Cure: let `ready_set_standing` always answer in the order in which things were done (for `back`: the plan from its end), and let `back` compare in one way for both states.
- Test: three accounts, taken back, the second one renamed after the yes; read again, yes, the third goes and the renamed one stays. Once more by a second person.

**2. A taking back that is finished but not ended blocks the set for that company for good.**
`ready-set-run.ts:999-1008` (the end is a transaction of its own after the last step), `apps/web/src/ready-set-screen.ts:192-195`.
- The server is lost between the last step and `end`, or the answer to the last COMMIT is lost ("It is not known yet whether this step was done. "Go on" finds out"). Everything is taken back, the run stays `back`. The page says "It was taken back" and has no button at all, so nobody can press "Go on". `ready_set_keep` refuses (`readySet.agreed`), Today no longer offers it. The company can never begin this set again.
- Cure, best in the database: a run in `back` with nothing left to take back counts as ended in `ready_set_now`, or `ready_set_keep` ends it itself when somebody begins again. Then no second transaction has to succeed.
- Test: `cutAt` at `end` (or a lost answer to the last COMMIT), then begin again.

**3. A set that is changed in Customize after the yes: old answers are open to who lacks the right, taking back breaks, and a new act counts as done.**
`ready-set-run.ts:316-355, 395-398, 723, 790-791, 816-820`. The rights asked, the operations known and the match with what stands all come from the set as it is TODAY, not from what was done.
- *Reading.* The set did "First day" and "Accounts". Somebody takes the accounts out of the set. `needs` is now the right to the first day alone. Who holds only that opens the page and reads every account number and name of the old run (`plan`, `answers`). From slice 2 on these are amounts. That is must 3 of the design read, open again by another way.
- *Taking back.* `operations.get(step.act)!.operation` is empty for the act that is no longer in the set: the page ends in a fault, and what was done cannot be taken back by the set. A set that is taken off whole works; a changed one does not.
- *Counted as done.* A set made by the form names its steps by place (`step1`, `step2`). Cut off after `step1` = first day, the set is changed to "Put account" alone. "Change what is left" then finds `step1` standing: "Done". The account is never made and nobody is told.
- Cure: keep with every step of the plan the right (`p`, `r`) of its act. `ready_set_read` and `ready_set_enter` ask, beside `needs`, for every right that the stored plan and what stands name; then a caller that forgets one opens nothing either. Take the acts to know from the set AND from what stands. Match a standing step by its key and its act; the same key with another act is a new step under a key of its own.
- Test: the made-up set changed after the yes, with a person who holds one right, a taking back, and a changed step at the same place.

**4. Taking back switches off an account that is in use by now.**
`packages/canonical-model/src/books-acts.ts:154-166`; `ledger_apply_account_put` (0296:717) compares only name and on/off.
- The set makes 1040. The bookkeeper then books on it, or chooses it as the account that invoices post to. "Take it back" switches it off without a word; from then on every such posting is refused (`ledger.accountInactive`). Must 2 of the design read says: an account "renamed or used elsewhere" stays, by name. Only renamed is cured, and the mended design lost the word "used".
- Cure: the act says in its `takenBack` that it asks whether what it made is used; the ledger answers, under its own lock, whether the account has a line, stands in the account map, or is named by a bank account, asset or other setting of the books. If so it stays, with the reason, before the yes and again at the step. General: an act says it, the runner knows no act.
- If the ledger needs a new function or a changed one for this, it goes on the owner's list.
- Test: 1040 with one entry stays; 1050 chosen in the account map stays; 1060 unused goes.

## Shoulds

1. **The robot is not named in the database's wall.** `ready_set_go` asks for an AI and for the robot of a workflow. There is one answer for all of it since 0245: `north_star_internal.is_not_a_person(tn,en,me)`. Use it. Today nothing gets through (a standing robot can hold no role, and the program refuses it as well), but the wall says less than its comment.
2. **Opening the page goes on by itself.** `data-step-go-on` stands on the page of a plain visit too, not only on the answer to a press. Who comes back the next day to change the rest or to take it back has 0.4 seconds before the rest is done. Put the mark only on the answer to `yes` and `goOn`; after a visit a person presses.
3. **Who lacks a right cannot send the offer away.** "Not for me" wants every right, so the line stays on their Today. The order says: who does not want it never sees it again. Let who holds one of the rights keep their own "Not for me"; it tells nothing.
4. **A set that is done can never be done a second time**, unless it was taken back; one with a first day never at all. For our start that is right. For a company's own ("one more bank account") it is not. Offer "Begin again" once all is done, or say on the page of "New set" that a set is done once.
5. **The operation is not compared before a step.** If a release gives the act another operation, the receipt has another name than the plan, and the step is done but never counts as done. Compare `operations.get(step.act)` with `step.operation` and stop with "read what is left again". The design also says that after a changed design the rest is asked anew; today the old plan goes on.
6. **How long it reads.** `rehearsedAgain` and the loop of taking back begin the whole rehearsal again for each step that goes the other way: thirty accounts switched on again are thirty-one rehearsals, for each reading and once more at the yes. Go on from the step, or ask the acts first. Measure one set of 100 rows and write it down. One rehearsal may take 30 seconds and holds the rows it touches; with a first day that is the company's row of the books. When it runs out of time the person reads "Somebody else is working on the same records", which is then not true.
7. **Today asks twice.** `offered` and `all` both look up every set, each time with a transaction and the rights of each act. Ask once.
8. **`readySets` in `composition-root.ts:400`** has no `identityMode === 'LOCAL_DEMO'` before it, as the other closed things there have. The real sign-in does not use this file, so it is closed; put it with the others.
9. `ready_set_go` has no limit on the size of plan and answers; `ready_set_keep` has 200000. Give it one.
10. A list of an engine under `offered.noneIn` that does not exist is accepted and the set is then never offered, silently. Refuse it as a missing record type is refused.
11. A row that is done and is then changed in the answers shows "Done" with the old values and does not say that the change does nothing. Say it.
12. **Words in the public repository.** Lines 13 and 14 of the migration and question 2 of the record describe what a careless caller could read. After must 3 it is no longer so; take the sentences out.

## The reader's questions, as rulings

1. **Can anything but the next step of one's own yes come through `ready_set_go`? No.** The lock comes first and the state is read after it, in read committed. The verb `step` wants: the last version, its person, the first step without a receipt, by its key. An AI, a workflow, another person's yes, an older revision, a second press and a step out of order are refused. A yes that is sent again finds a newer revision. The key of a step is made by the server at the yes, and a receipt counts only with the operation and a person who gave a yes in this very run. What a caller could still do is only what the act itself lets them do with their own right.
2. **`needs` said by the program: right in kind, as file imports do it, but not enough here,** because a run outlives the set it was made from: must 3.
3. **The rehearsal: nothing stays.** One transaction, ended by ROLLBACK, marked as a rehearsal that the database never lets commit (0105). Receipts, outbox, invocations, grants and numbers are rows in it. The two acts write no file, send no mail and call nobody. Each new act that gets `inSet` has to be looked at for this again; the comment in `step-catalog.ts` says it, no test holds an act to it.

## What I checked and found right

- **The functions:** the three are SECURITY DEFINER with `search_path=pg_catalog,pg_temp`; the six helpers are taken from PUBLIC and granted to nobody. Customer, environment and person come from the trusted settings. The company is said by the caller and held to it by the person's role for that company; each act asks its own right again.
- **The tables:** row security on and forced, no policy, no grant, no change or delete by a trigger, TRUNCATE too. Another company's run is not found.
- **Two at once, cut off, lost answer:** lock, receipt and act are in one transaction. The step that was committed without an answer is found by its receipt. The receipt is looked up by its key (tenant, environment, operation, key), so it is fast.
- **What the yes covers:** release, company, set, revision, answers, and everything each act said. Read again in the transaction that writes, and the act compares under its own lock.
- **First day and accounts stay together**, and that is read before the first yes (must 2 of the design read, first part). Who lacks a right gets no answer and no amount while the set is unchanged (must 3). Must 1 belongs to slices 2 and 3; nothing of ours is offered yet.
- **Closed:** no `readySets` in `pilot-composition-root.ts`; `declareReadySet` stands in the list that waits for its own review. The assistant can only propose the set as a change; there is no tool that says yes, and its lines come in the second step.
- **RULE ZERO holds.** Runner, page and database know no act, set or type by name. An act says itself that it may stand in a set. The proof is a made-up type and a made-up set. A company makes, changes and takes off its own; rows and conditions only by the assistant, the form gives a choice of acts.
- **The seven controls** each break one thing and name its red.
- **Texts:** no names of people, products or private projects.

**What the tests do not cover:** the four musts; the wall against a workflow's robot (only the AI half has a control); the program's own refusal of an AI (`personHere`); the verb `end`; a change to the set after the yes; a set of many rows; a person whose right comes from a tick for one company (the database then says that the right is missing, so such a person cannot use a set: say so in the record or let it in).

## For the joiner

- **Number:** 0408 is taken on main (0408 to 0412). Batch 290 has 0413 to 0415, batch 291 has 0416 to 0419, so 0420 is the first free one as I write; other lanes want it too. The file name also stands in five controls of `test/evidence/BOOKS-START-1.expected-red.json`, and the number in `ready-set-words.ts`.
- **Locks (0409, part 8):** one call only, `pg_advisory_xact_lock(bigint)` in `north_star_internal.ready_set_enter`. It is reached only through `ready_set_keep` and `ready_set_go`, called by `north_star_runtime`, and runs with the rights of the functions' owner, who keeps all locks. `north_star_runtime` has this one by itself too. No new line in `lock-rights.txt`, no temporary table, no large object.
- **No function of others is written again** here, and batches 290 and 291 write none of the ones this uses.
- **Order:** batches 290 and 291 do not hold BOOKS-PARTS-1 (`books-acts.ts`, `company-act-step.ts`). It goes in first, at its newer head: that cures the two reds the record names.
- **44 files clash or touch** with 290 and 291. By hand: `step-catalog.ts`, `surface-runtime.ts`, `serving-gateways.ts`, `record-choices.ts`, `schemas.ts`, `normalize.ts`, `ai-draft.ts`, `ai-draft-kinds.ts` (one sentence made shorter there only for the size of the first call), `change-kinds/index.ts`, `staff-review-kinds.ts`. Made anew, never merged: `schema.snapshot.json`, `ci.yml` and the test lists in `package.json`, `change-kinds.json`, `staff-kind-fields.json`, `AI-COVERAGE.md`. Counts: tables 394 on batch 291, plus 4 here; `CLASSIFIED` 2821 there, plus 5 here; add what BOOKS-PARTS-1 brings.
- **The assistant's first call** was brought under its limit on both sides separately. Measure it on the joined tree.
- `READY_SETS_AGENT_READER` 7 is free on batch 291.

## For the owner: everything new

**Functions, all for the login `north_star_runtime` only**
- `ready_set_read`: shows a person who holds every right the set needs what was filled in, agreed to and done in this company; who holds only some learns which are missing and that somebody began; who holds none learns nothing.
- `ready_set_keep`: saves half-filled answers, or this person's "Not for me", for who holds every right.
- `ready_set_go`: keeps a person's one yes, lets that person's next step through, notes why a step stopped, and takes back; never for an AI or a robot.
- Six helpers inside the database that no login may call.

**Tables, which no login may read or write directly; nothing in them is ever changed or deleted**
- `ready_set_runs`: that a company began a set, who and when.
- `ready_set_versions`: every saved state of it: the answers, the plan that was agreed to, and by whom.
- `ready_set_stops`: which step stopped, and what it said.
- `ready_set_passed`: who said "Not for me".

**Rights:** no new right, role, login or kind of account. New in kind: one yes of a person covers several acts of the books, one after the other, only while that person holds the right to each. Closed in the real sign-in.
