# COPY-RECORD-1 — any record copied with its lines into a new one

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/COPY-RECORD-1` from `packet/BATCH-286` de8fb8978 (merged again at 540246786), with PROVE-1 04b17f80f and LINES-AT-ONCE-1 50067b7a0. **No migration, grant, right or role.** One new change kind, closed for staff. Critical by content: rights, company separation, once only, prices. Code read: ACCEPT at 93d00cb359; the speed work after it is not read yet.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The button block (one more act, `copyRecord`), the general form and review, and the one writer of a record with lines. A company says what a copy takes along, on any record type it has or makes, and names, moves and takes off the button. No page is made and no code names a type.

## What a company sets up (one change kind, `declareRecordCopy`)
On a record type: a **name** ("New version"); **what goes along** (fields and links of the record and of each kind of its lines; a kind with nothing ticked stays behind); **prices and starting values** "as they were" or "as they are today"; and, each if it wants, a link of the new one **back** to the first, one link **asked for** (the customer of a new quote) and one text **asked for** (its name). A type may have several copies; the button asks which, unless there is one or the company fixes it on a button of its own.

**Never goes along, and is not offered:** numbers the system gives, the stage, what is worked out, tax, totals, whatever must be different on each, files. A type that only its own steps move on (invoice, bill, payment, credit, receipt, shipment, reservation: its own create asks one state of an ordinary field) **cannot be copied**, and Customize says why. Postings, signatures, payments and sendings stand in their engines' books; the writer makes a draft and presses none of them. **Days start anew** too; a required day without a start of its own may be ticked, else no copy could be made.

## What a person presses and reads
The button, a form (only if something is asked), the review, one yes. With nothing to ask the button opens on the review. The review has the new record and all its lines, and says:
- **what differs**, by line and column: as it was and as it is now, with the name of the price list an old price came from and its end (not whose list it is); a price left to the setup has no such row. "As they are today" takes ours where the setup gives one; a price typed by hand stays and is said to have no other. "As they were" keeps the old one and names every one that differs;
- **a price this person may not set** stays the setup's own, named by line;
- **what stays behind** by the setup, and **what is not shown to this person**, by name, in the words of the lists' files;
- what it is linked back to.

## Refused, in words
No right to add the type or a kind of its lines; a required value missing, a linked record archived or not theirs (line and column, nothing is made); the record not here or not theirs; something changed since the look (the new review comes); more than 500 lines. A fixed copy that this person may not use: "not offered to you here". In Customize: nothing ticked; a required field neither along, asked for nor with a start, each by name; a type nobody can add to; a name that is there already.

## Once only
The key of the form is the writer's key: two presses at once make one, and the second is told of the first's. The mark of the look covers every value, link, difference and rule read; at the yes the record is read again. Two people with two forms make two on purpose. Undo: the new one is a draft and is archived like any other; the first is never touched. A type that sets up no copy compiles to the bytes it had.

## The writer of LINES-AT-ONCE-1, three things made ours by the second note
1. **A rule of a record over its lines is asked once, after the last line**, in the look and in the press, through `requireCreatedTotalsValidation`: "at most 2" copies 2 and refuses 3; "at least 2" can be made with 3. A create puts the question off (`putOffTotals`), `askPutOffTotals` asks it.
2. A given link and a given text that lead to other prices are told apart (`askedAnew`). 3. A moment is compared as it is written, with its clock (`sameValue`): one moment written on two clocks is told as different, which tells too much and never too little.

**FOR THE JOIN WITH TOTALS-RULE-1 (nothing of it is built here):** its limits are asked "once, at the end of the act". For this writer the act is the whole `run` in `postgres-provider/src/record-with-lines.ts`, not each create in it. Its check hangs in where `askPutOffTotals(header.recordId)` is called: after the last line, inside the one transaction and inside the reading of rules, so that look and press ask the same and the mark covers it. Both packets change `module-runtime-interpreter.ts` (the create) and `record-writer-transaction.ts`: read those two by hand.

## The two faults of "Fill lines"
(a) Customize refuses one that leaves out a required column, by its name; one that stands already says on the page which column is missing. (b) The job page offers a fill once: a line-fill command without a word of its own is no longer drawn as the button "List".

## Limits
- 30 lines: review 1.7 s. 500 lines at today's prices: review 9.9 s, the yes 9.4 s, of the 60 s allowed. One look or press at a time on each host. A second look is made only where the setup has no price today for some line; a yes sent without its proof looks first, as before.
- Lines of lines stay behind, and the review says so. Not here: files, copying into another company, many at once, a copy that moves the first one's stage.
- The assistant drafts the setup; it presses no copy. The button is an `engineAction`, closed in the real sign-in.

## Speed: where 500 lines spent their time, and what took it out
Measured by statement in this sandbox (the same tea house, 500 lines at today's prices); the script's own "before" ran with a profiler on, which adds a little:

| | review before | press before | review now | press now |
|---|---|---|---|---|
| Whole (test alone) | 35.4 s | 47.2 s | 9.9 s | 9.4 s |
| Whole (measuring script) | 32.9 s | 40.8 s | 7.1 s | 6.9 s |
| Runs of 500 creates | 2 | 3 | 1 | 1 |
| Statements | 46,689 | 62,821 | 13,843 | 13,828 |
| of them the rights, asked one by one | 7,586 (10.9 s) | 10,602 (13.2 s) | 40 | 37 |
| Work of the host itself | 16.1 s | 19.5 s | 3.9 s | 3.7 s |

1. **Rights in a set.** After the record itself the writer holds the policy epoch (`holdRights`), which every change of a role, membership or grant must move first, and reads the person's grants once. Each line is still decided, of those grants. Not for an AI employee, scheduled work or a workflow's ceiling: those stay live. One line's `lock_current_policy_epoch` was there before; it comes one line earlier now.
2. **Source lines in one snapshot** (`withManyReads`, there already): rights read once, and all read again if they moved.
3. **Today's prices in one look.** All that the setup fills in is asked of it at once (`anew`); the writer tells the old value beside its own.
4. **The yes writes once.** The review's proof says which values were left to the setup. What was written is made into the same review inside the transaction, compared with what was agreed (`stillAgreed`), and only then kept. The proof decides nothing: a changed one is refused.
5. The query catalogue of a release is not written out again for each line. No limit was raised and nothing is kept between two people or two requests.

## Controls (8), each run red and restored on this code
`copy-price-past-a-right-is-told`, `copy-todays-prices`, `copy-as-it-was-read`, `copy-yes-compared-in-its-write` (new), `copy-withheld-is-told`, `copy-right-to-add`, `given-record-rule-over-its-lines`, `given-record-rights-stand-still` (new).

## Gates (Node 22.22.2, PostgreSQL 16, in the sandbox; 0 failed, 0 skipped unless said)
- **Again after the speed work, whole files:** `record-copy` 14, `-prices` 8, `-large` 2, `record-with-lines` 8, `-rules` 8, `-people` 7, `-assistant` 8, `-customize` 3, `-totals` 2, `prove-1-parts-versions` 7, `current-policy` 2; 205 unit and integration tests around the query catalogue; `declare-record-copy-customize` and `company-rule` 26 (its pin of the offers taken again: nine offers gone, nothing new); `ai-builder-parity`, `step-buttons`. Types, lint, `regen-shared --check`, `check-expected-red`: green. Everything below is of 93d00cb359 and was not run again: neighbours, build, architecture folder.
- **Done when:** `record-copy` 13 (version 2 with 30 lines from one yes; jobs that began stay on 1; two presses make one; the 3 changed prices named), `record-copy-prices` 8, `record-copy-large` 2 (500 lines, 501 refused), `prove-1-parts-versions` 7 (its gap turned round: version 2 by clicks), `declare-record-copy-customize`.
- **The writer:** `record-with-lines` 8, `-rules` 8, `-people` 6, `-assistant` 8, `-customize` 3, `-totals` 2.
- **Neighbours:** `line-fill`, `-append`, `-member` 1 each, `job-gaps-276` 6, `step-buttons-clicks` 8, `own-buttons-clicks` 3, `change-link-button` 10, `record-follows-doors` 5, `link-start-fill` 1, `filtered-aggregates` 6, `price-lists` 6.
- **Unit, integration, compiler:** every file that reads a changed one (172). The pair list was made again: a copy goes with every other part of an order, no pair is refused.
- **Production build**, both type checks, eslint and prettier on touched files, `regen-shared --check`, `check-expected-red`, `ci-tiers` ("no job … twice"): green. The build found one thing the type checks do not: a type that has to be written out in `serving-gateways.ts`.
- **Architecture, whole folder:** red only what this sandbox cannot do (no real Docker, user root), as in LINES-AT-ONCE-1: `dependency-boundaries` 3, `repository-hygiene` 1, `test-lock-observability` 2. **For the orchestrator to run.**
- **Lists that grew, each on purpose:** `general-blocks.baseline.json` (the kind, as part of the button block), `change-kinds.json`, `staff-kind-fields.json`, the pairs of blocks and parts, the language decision. `company-rule-pins.json`: targets, schema and words taken again; compared as text with the batch, customer B is offered this kind (also as a member of a set) and nothing else moved.
- **Not verified:** hosted CI; the speed on another host; a real model drafting a copy; more than two presses at once.
- One push (25c5a0a18) went out with `check-expected-red` red (an empty list of controls); the next cured it.

Provisional, for the join: operation reader 284, shards 853 to 862. The later cures of BATCH-286 (a draft compiles once; a saved form with a button it brought opens filled) are not merged here; this kind brings a button too, so look at its saved draft once after the join.

## Test it yourself
1. Customize, a record type with lines, "Make a copy": tick what goes along, choose "as they are today", publish. On a record of it press the button, read what changed, say yes: a new draft stands with all its lines.
2. Raise a price first, then copy: the review names the old and the new one. Choose "as they were": the old one stays, and the difference is still named.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/record-copy.test.ts` (three minutes) is the "done when".
