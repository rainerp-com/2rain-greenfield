Verdict: REVISE
748402a988fea1fcfc3f60c653d943b2ff249603
# NUMBER-OWN-1: independent review, round 3 (reading only; aefae72cf..748402a98; nothing was run)

The short transactions themselves are sound. Three small faults stand around them: a press can do nothing for ever, records left out are no longer told, and the next number depends on what the person may see. Each is a few lines and one test. Round 1 in full: commit f423cdf61; round 2 (ACCEPT at aefae72cf): 3cff01544.

## Round 3: blocking
**R1. On a type with very many old records the press gives nothing, and never will.** `give-numbers.ts:372` starts the clock before `following` reads every record without a number and the first history line of each. The loop asks the clock BEFORE its first part (`:395`). If that reading takes 3.5 seconds, no part runs, `last` is `reachable[-1]` (`:455`), so there is no `next` and no `stopped`.
- Example: 200,000 old jobs on a busy or cold database. The page says "No record got a number.", without a reason and without a button. Every new press does the same.
- The measuring script does not see it: it has 5,000 records without a number (`BLANK`), not 50,000.
- Fix: always do the first part, or start the clock after the reading. Test: a press whose time is already used up still does one part and names the next place. Measure with BLANK=50000 too.

**R2. Records that are left out are told for 0.4 seconds, then forgotten.** The page now goes on by itself (`surface-client.ts`, last block; `component-registry.ts:5662`), and each page tells only its own part. The last page returns early (`:5651`) and does not say that some still have none.
- Example: 1,200 old jobs, three of the oldest closed. "3 records were left out because ..." flashes by. The last page says "180 records got their number: J-1118 to J-1297." and nothing else. The person believes all are done. The count of all the parts is not told either.
- This is what the control `no1-left-out-in-silence` promises to prevent; that control sees one part only.
- Fix: carry the sums (given, first, last, each reason) from part to part, or stop when something was left out; the last page says how many still have none. Test in the browser: two parts, one locked record in the first, and the last page names it. No test presses the page that goes on by itself at all: the one check is that a stopped page does not.

**R3. The next number moves on only if the person may see the number.** `give-numbers.ts:428-431`: a save that succeeded but whose answer does not carry the field is counted as "waits for approval", and `next` stays. The following record is then given the SAME number. Before this round each record read the highest again, so this could not happen.
- On this commit alone I found no way to reach it: only costs and agreed prices are taken out of an answer. READ-SCOPE-1, meant for the same batch, takes out any field an owner added when it is hidden from a role (`readBackWithoutGuardedFields`, its `hideableFields`).
- Example after the join: "Old number", typed until now, is numbered and hidden from the role Workshop, which may edit jobs. A mechanic presses "Give numbers": 25 jobs get J-0151, the next 25 J-0152. A typed field has no unique key, so nothing stops it.
- Fix: after `outcome === 'succeeded'` always go one further, and count it as given; tell the number from `numberText(field, next)` only to who may read it. Test: a save whose answer lacks the field, then the next record has another number.

## Round 3: what was asked at the acceptance
| Asked | State |
|---|---|
| Measure 50,000 records, write plan and times in the record | not done. The script now also times one press, but no figure stands in the record, the commit or anywhere else I looked. "A third of the reading time" and "about five seconds" are claims. |
| N8: a fault still says how many | done. `stopped`, with a test that breaks at the 13th record and goes on, and the control `no1-fault-in-silence`. |
| Copy | done. A copy gets the next number; the same press again makes nothing. |
| Repeating draft | done, as "does not exist here": such drafts are invoices, and numbering them is refused. |
| Customer's link | done, as "does not exist here": a link cannot carry a move that also makes a record. |
| A control for D7 | done: `no1-older-release-at-go-live` takes out the fence a write holds. |
| The record | not done. |

## Round 3: the short transactions
- **Twice or skipped.** 25 records, one lock of the series held to commit, the highest read once after it (read committed). A refused record goes back alone, its number is used for the next. Apart from R3 I found no way to one number twice.
- **A new record in between** gets its number between two parts, so a later old record gets a higher one. The page says so before the yes. A person who creates waits for one part at most; how long is not measured.
- **Two people press at once.** The second skips rows the first holds and says "changed at the same moment", also for records that have their number by then. Not elegant, not wrong.
- **A break in the middle.** What was committed stays, a part that did not commit is not counted, and the next press goes on after the last one tried.
- **Two companies.** Rows and right by company, the number by series; a row whose revision moved is left out. Not mixed.
- **A typed number** is still never written over: the row is checked again at the save (`no1-number-written-over`, now with the number 9000).
- **The quick reading** (`module-runtime-interpreter.ts:11262-11274`) takes only `J-` and 1 to 18 digits; every other text goes through the old pattern. Same answer. Built-in series send the same text as before.
- **Older controls:** I counted the `original` of all 422 controls that touch the changed files: once each. Tests: the 200-record page test became 40 and 20 records, with the fault added; nothing it proved is gone, except what R2 names.

## Round 3: smaller
- T1. The yes was read for one set of letters. If another first number or other letters go live while the page goes on, it goes on with those. Send the letters along and stop when they differ.
- T2. A deadlock inside one record's save is caught there and ends the press as a "fault"; the comment says the part is tried again. It is only when the deadlock comes at the part's own locks.
- T3. A record that fails every time holds back all behind it, and neither the page nor the log names it. Write its ID in `GIVE_NUMBERS_STOPPED`.
- T4. The refusal of a left-out record rolls back with its save, so its line in the log of refused actions is gone, as with a file import. One line in the record.

## Round 2: the points of round 1
| Point | State | Where |
|---|---|---|
| B1 more than 10,000 records | done | The index is gone. The number stays outside the stored search key (`compiler/src/storage.ts:941, 1012`), so no step with the 10,000 limit runs for it, whoever's rows they are. `own-numbering-large.test.ts`: 12,000 own and 10,001 rows of another customer stand there first; then draft, yes, live, create, for a new field and for a typed one. Control `no1-many-records`. The times are missing in the record. |
| B2 white space hides a number | done | `BLANK` on both sides in `typedNumberPattern` (`module-runtime-interpreter.ts:11211-11225`), used for the next number and for the start. The stored text is not changed. A real file import is tested ("A-0101 ", " a-0150"). Control `no1-white-space-counts`. |
| B3 number unique over all companies | done | `give-numbers.ts:135`: whose records and whose right (`company`) is now apart from which series (`series`). Tested with two blanks in each of two companies, after the other company's R-0009. Control `no1-press-stays-in-its-company`. |
| N1 other forms are not mentioned | done | Counted at the draft and written into the change (`customization-service.ts:7080`, `own-numbering.ts:312`). A count sent by the author is taken off (tested with 77). |
| N2 the refusal tells another company's number | done | `own-numbering.ts:264`; control `no1-other-company-told`. A must still start above B's highest: it is said, not solved. |
| N3 second numbered field, same key ID | done | `free()` in `apply/declare-numbering.ts:216`; `called-by-number.ts:42-48` finds the real name. Tested. |
| N4 a move asks for the field | done, both ways | `writerOf` (`own-numbering.ts:187`) and `apply/approval.ts:191`. Tested. |
| N5 only the digits change | done | `own-numbering.ts:308`. Tested. |
| N6 a linked list no longer finds by the old name | not done | `searchPredicate` still reads one label of a linked record. Small; name it in the record. |
| N7 count read before the right | done | `give-numbers.ts:248`, 403 on the page. |
| N8 an unknown error loses the count of a press | not done | `give-numbers.ts:327`. Nothing is lost, the next press goes on. Small. |
| N9 the record | not done | See below. |

Proofs that were missing:
- Done: never written over (control `no1-number-written-over`); the right to press (`no1-right-to-press`); a file import before and after go-live; an automation, stepped again without a second record; the press on a type every company shares.
- Not done: a repeating draft, a copy, a customer's link. No test and no word yet. By reading, every create goes through the two calls of `assignDocumentNumbers` (`module-runtime-interpreter.ts:2077, 3079`). The record must name each way, or say that it does not exist for these types.
- Not done: which control holds D7 (the old release at go-live). The test is there, in `own-numbering-typed.test.ts`.

## Round 2: the repairs, read for new faults
- **Two at once.** Unchanged: the series' lock is held to commit, and the highest is read after it. White space can only make the highest higher. No way found to one number twice. A number is left out only when somebody has typed a higher one, and that is said.
- **Two companies.** A series per company reads its own company's records only. One series for all reads all. The press never leaves its company. Right in both directions.
- **Far more than 10,000 records.** Live goes through. The preparation is one database transaction, so a stop half way leaves nothing behind; it waits at most 5 seconds for a table that is in use, then gives up and can be sent again. A new field writes the whole table once, and saves of that type wait meanwhile, for every customer in that table. Every new unique field does that today.
- **Spaces, capitals, zeros.** `A-0101 `, ` a-0150`, `J-150` and `J-0150` all count by their value. `A0160` and `A 0170` do not, and the approver reads how many.
- **Rollback and live again.** The table is asked, not the live design, so the start is refused if a number is there. A number that was in the search key stays in it, one beside it stays beside; the search finds both (tested before and after taking it off).
- **Older tests and controls: none weaker.** I counted each `original` of the 15 controls here and of SALES-PARITY: once each. In SALES-PARITY only the expected words of one control moved to today's sentence for the same unique key; its mutation is the same. The browser test became stronger: it used `search=`, which filtered nothing, and now uses `q=` and checks that the other job is not found.

## Smaller points of round 2 (not blocking)
- S1. **Time.** Without the index, a typed field has no index that starts with the company. The database then goes through all records of the customer, the other companies' too, at every create and under the lock. Nothing of them is shown, but D6 ("company B's records are not read") no longer holds as written. The coordinator allowed slower; the record must say how slow.
- S2. **A press costs 200 such reads**, and 12,000 old records need 61 presses, 50,000 need 250. `own-number-next.ts` measures a create and what the list asks, but not a press. Measure one press with 50,000 and 200,000 rows. If it takes longer than about half a minute, that is a named next step.
- S3. The second half of `besideKey` (`storage.ts:947-953`) is not limited to numbered fields. Any field whose folded text was stored but was not in the key now stays outside for good, for example one cut by the limit of 12 that would later move up. The search still finds it. The storage plan of such a type differs from what the same change gave before, so a change drafted before this release and approved after it could be answered "not reproducible". Rare, and no customer is live; one line in the record.
- S4. The number of values that do not count is summed over all companies, so somebody who knows one company learns a count of the others. No value is shown.
- S5. "Every record has its number" is still said when the address names no company, or a type that is not numbered (`component-registry.ts:5645`). The list never links there.
- S6. Taking numbering off puts the field into every import page of the type, also one that never had it (`apply/declare-numbering.ts:199`).
- S7. No-break and zero-width spaces are in the pattern, but only plain spaces are tested. One more line in the file of the edges test proves them.

## The record must say (still open: at 748402a98 it is the DESIGN text)
1. Status and tier, the tip, and the green runs with their numbers; the 15 controls with the run that proved them red.
2. Point 2: "no storage changes" is wrong. A new field adds a column, its folded text and a unique key; a typed one that becomes the name adds an index. The search key is not rebuilt.
3. Point 4, point 5 and the last line of "decided unless told otherwise" describe numbering at the next create without history. Built is: a press "Give numbers", 200 at a time, each record saved by the type's own Edit with a history line, oldest first, after the highest there is; locked ones are left out and said.
4. The rulings D1 to D7, each with its test and control. For D3 a list of every way a record is made (form, assistant, button, move, opened record, repeated request, import, automation, repeating draft, copy, customer's link).
5. D6 and B1: the plan of the query and the times of `own-number-next.ts`, for a typed and for a new field: draft, yes, live, a create before and after, what the list asks, twenty at once, one press. And that other companies' rows of the same customer are gone through where no index serves.
6. What does not count (J0150, J 0150), that the start stands above the highest of ALL companies, and that a file after go-live cannot bring numbers.
7. What stays open: N6, N8, S3, and numbers given at a later stage.
8. Reader 210, no migration, closed in the real sign-in.

## For the join
- **Reader 210** as agreed: still free on main b2e761bc9 and on every row branch I looked at (taken there: 211, 219, 220, 221). If the joiner wants it in order instead, the next free one after 222. Nothing but the constant and its list changes.
- **Migration:** none; nothing under `db/` changed.
- **READ-SCOPE-1 in the same batch:** R3 must be in before the two meet. One joined test: number hidden from the role, two old records, one press, two different numbers.
- **`staff_part_waits` and `onNoForm`:** nothing to add. `declareNumbering` is closed as a whole kind, and no ready form writes it.
- **Conflicts with main:** `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`, and line 1 of `kept-records.test.ts` (main: shard 215, here: 357). Take main's numbers and place this row's test files again; BATCH-269 goes up to shard 456.
- `scripts/new-change-kind.mjs` starts after `numberingKind`; `company-rule-pins.json` moves with every row that changes the schema or the words.

## Not verified
No test or control was run. The times. Whether R1 is reached at 50,000 records or only later. Company B's two pin texts. Whether a saved form layout that places the number field still compiles after numbering.
