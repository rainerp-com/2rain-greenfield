Verdict: ACCEPT
6a50d830582604c846f15963fad35dcabed2f6f5
# NUMBER-OWN-1: independent review, round 4 (reading only; 748402a98..6a50d8305; nothing was run)

No blocking point is left. R1, R2, R3 and T1 are repaired, each with a test and a control. **Before the join, still missing:** the measured times, the final record (it says DESIGN) and the green gates. Earlier rounds in full on this branch: f423cdf61 (1), 3cff01544 (2), ffe94eed5 (3).

## Round 4
| Point | State | Where |
|---|---|---|
| R1 every press does a part | done | `postgres-provider/src/give-numbers.ts:403, 427`: the clock starts after the reading and is not asked before the first part. Control `no1-press-does-one-part`. |
| R1 the reading is bounded | not done | `following` is unchanged: each part reads every record of the company, and the first history line of each one without a number, to take 1,001 (`:251-255`). It can be slow, but no longer stops anything in silence. |
| R1 200,000 records measured | not shown | The script can time the reading alone now; it still has 5,000 records without a number unless told otherwise. No figure in the record or the commit. |
| R2 the last page tells all | done | The form carries the sums; `component-registry.ts:5670` says how many still have none, with the reasons, and offers "Try these again". Tested in a browser over three parts with one locked record in the first. Control `no1-sum-forgotten`. |
| R3 the next number | done | `:467` moves on after every save that succeeded, whatever the answer shows. `assertGiven` (`:326, 481`) reads the part back before it is kept: each record its own number, no two alike, else the part goes back. Control `no1-number-not-shown`. |
| T1 a new release | done | `surface-runtime.ts:15428`: a yes given to another release gives nothing, says so and shows the new offer. Control `no1-new-release-new-yes`. |

- **New faults in the repairs:** none of medium or higher. The sums come back from the browser, but only the page's words use them. A person who may not see the field reads how many, not which. The page goes on also after a part that gave nothing; it always moves to a later record, so it ends.
- **Beyond these points:** only what they need, and "Try these again". Three older controls name more tests they break. I counted the `original` of the 137 controls that touch the changed files: once each. No test became weaker.
- **Small, still open:** T2, T3 (a record that fails every time holds back all behind it, and the log does not name it) and T4 below.
- **Because the reading is not bounded**, the record must give the time of one part with 200,000 records and 50,000 without a number, and what the whole run takes. If one reading takes more than a few seconds, limit it in a later row; it is not a danger to the numbers.

## Round 3: the blocking points, now repaired
R1: a press could end without doing anything when the first reading took 3.5 seconds. R2: records left out in an earlier part were not told at the end. R3: the next number moved on only if the answer showed the number, so 25 records could get the same one.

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

## The record must say (still open: at 6a50d8305 it is the DESIGN text)
1. Status and tier, the tip, and the green runs with their numbers; the 15 controls with the run that proved them red.
2. Point 2: "no storage changes" is wrong. A new field adds a column, its folded text and a unique key; a typed one that becomes the name adds an index. The search key is not rebuilt.
3. Point 4, point 5 and the last line of "decided unless told otherwise" describe numbering at the next create without history. Built is: a press "Give numbers", 200 at a time, each record saved by the type's own Edit with a history line, oldest first, after the highest there is; locked ones are left out and said.
4. The rulings D1 to D7, each with its test and control. For D3 a list of every way a record is made (form, assistant, button, move, opened record, repeated request, import, automation, repeating draft, copy, customer's link).
5. D6 and B1: the plan of the query and the times of `own-number-next.ts`, for a typed and for a new field: draft, yes, live, a create before and after, what the list asks, twenty at once, one press. And that other companies' rows of the same customer are gone through where no index serves.
6. What does not count (J0150, J 0150), that the start stands above the highest of ALL companies, and that a file after go-live cannot bring numbers.
7. What stays open: N6, S3, and numbers given at a later stage.
8. Reader 210, no migration, closed in the real sign-in.

## For the join
- **Reader 210** as agreed: still free on main b2e761bc9 and on every row branch I looked at (taken there: 211, 219, 220, 221). If the joiner wants it in order instead, the next free one after 222. Nothing but the constant and its list changes.
- **Migration:** none; nothing under `db/` changed.
- **READ-SCOPE-1 in the same batch:** R3 is in. Still one joined test: number hidden from the role, two old records, one press, two different numbers.
- **`staff_part_waits` and `onNoForm`:** nothing to add. `declareNumbering` is closed as a whole kind, and no ready form writes it.
- **Conflicts with main:** `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`, and line 1 of `kept-records.test.ts` (main: shard 215, here: 357). Take main's numbers and place this row's test files again; BATCH-269 goes up to shard 456.
- `scripts/new-change-kind.mjs` starts after `numberingKind`; `company-rule-pins.json` moves with every row that changes the schema or the words.

## Not verified
No test or control was run. The times. Company B's two pin texts. Whether a saved form layout that places the number field still compiles after numbering.
