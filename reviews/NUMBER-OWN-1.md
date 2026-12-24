Verdict: ACCEPT
aefae72cf0cd3db9756474870c87b904c7cb63eb
# NUMBER-OWN-1: independent review, round 2 (reading only; b37e3bf13..aefae72cf; nothing was run)

The three blocking points of round 1 are repaired in the right place, each with a test and a control. I found no silent defect of medium or higher severity in the repairs. The merge still waits for the lane's gates and for the final record: it says DESIGN, and part of it is no longer true (see "The record must say"). Round 1 in full: commit f423cdf61 on this branch.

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

## The record must say
1. Status and tier, the tip, and the green runs with their numbers; the 15 controls with the run that proved them red.
2. Point 2: "no storage changes" is wrong. A new field adds a column, its folded text and a unique key; a typed one that becomes the name adds an index. The search key is not rebuilt.
3. Point 4, point 5 and the last line of "decided unless told otherwise" describe numbering at the next create without history. Built is: a press "Give numbers", 200 at a time, each record saved by the type's own Edit with a history line, oldest first, after the highest there is; locked ones are left out and said.
4. The rulings D1 to D7, each with its test and control. For D3 a list of every way a record is made (form, assistant, button, move, opened record, repeated request, import, automation, repeating draft, copy, customer's link).
5. D6 and B1: the plan of the query and the times of `own-number-next.ts`, for a typed and for a new field: draft, yes, live, a create before and after, what the list asks, twenty at once, one press. And that other companies' rows of the same customer are gone through where no index serves.
6. What does not count (J0150, J 0150), that the start stands above the highest of ALL companies, and that a file after go-live cannot bring numbers.
7. What stays open: N6, N8, S3, and numbers given at a later stage.
8. Reader 210, no migration, closed in the real sign-in.

## For the join
- **Migration:** none; nothing under `db/` changed.
- **Reader 210** (`OWN_NUMBERING_OPERATION_READER`): free on main b2e761bc9 and on the nine other row branches I looked at. Main already reads up to 218, so the highest number of the reader does not move, but 210 must be on its list.
- **`staff_part_waits` (0293) and `onNoForm`:** nothing to add. `declareNumbering` is closed as a whole kind (`STAFF_KINDS_AFTER_OWN_REVIEW`), and no ready form writes it. If a form ever does, or its own review opens it, both need an answer for `earlier: inOrder` and `remove`.
- **Conflicts with main:** `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`, and line 1 of `kept-records.test.ts` (main: shard 215, here: 357). Main already has shards to 369, so take main's numbers and place this row's test files again.
- `scripts/new-change-kind.mjs` starts after `numberingKind`: another row that adds a change kind moves the same lines.
- `company-rule-pins.json` moves again with every row that changes the schema or the words.

## Not verified
No test or control was run. The times. Company B's two pin texts. Whether a saved form layout that places the number field still compiles after numbering.
