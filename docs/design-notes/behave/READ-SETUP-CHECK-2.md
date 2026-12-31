# READ-SETUP-CHECK-2: ACCEPT WITH CHANGES. Three musts; much better than before, but its "nothing found" is still not to be believed for worked-out values

**For the owner.** This is the check that says what in a set-up will not fit. I made 18 new wrong designs with 18 right ones beside them, and one more about the calendar.
- **What is better.** The wrong designs of the first read are told now (their tests pass).
- **What is still wrong.** Of 18 wrong designs it calls 12 fine; the real program refused something in 10 of them, and the other two work. Most have one cause: it takes every value that the system works out, counts or fills in as good.
- **An example.** A batch may go out when every jar says "Approved". A formula fills that box, and only ever says "Good" or "Bad". No batch can ever go out. The check says "nothing found".
- **It also shouts once too often.** One shift is called off, and the check says the season is "stuck for ever". In the program somebody archives that shift, and the season ends.
- Nobody sees this check yet, so nobody is harmed. No product file is changed here.

Read at 5f70089d90. Beside this: `read-setup-check-2.designs.ts` (W01 to W15 and S1 to S6 were pushed before the check ran; W16 to W19 came after, and say so), `.run.ts` (what the check says), `.proof.ts` (PostgreSQL, one design each).

## MUST 1. A whole class: what the system fills in counts as given (RAN, each pressed, each right twin works)
| | What a person meets | The quiet key |
|---|---|---|
| W01 | "Walk" writes today on the ladder; the ladder's check then wants "Looked at by", which is empty: Walk is refused | `linkedSteps.setField.value:today` |
| W02 | "Prove" copies a day that stayed empty, at a stage where nobody can fill it in any more: never again | `linkedSteps.setField.value:field` |
| W04 | the lines have to say Approved, and their formula never does | `derivedDecimals.expression` |
| W05 | the fair ends when a tent is Down; a tent comes down only when the fair is Over: neither ever goes | `rollups.filter` |
| W12 | a label needs a code; the code is worked out from an empty box, and the box is held: no label ever | `derivedDecimals.expression` |
| W14 | "Ship" wants more than two sacks, and the sacks are held since "Close": stuck | `rollups.relationId` |

Where: `#elsewhere` in `config-check.ts` says yes to whatever stands in `keeps`, and `#written` looks at fixed values alone.
**Smallest cure:** as `lateNumbers` does already: such a value is "not known" wherever something asks for it (a condition, a check, a copy into a must, a step onto a type with a check on that box). Take these keys out of `quiet` for that case. Following the formula or the count can come later. NOT CHECKED: how many types turn to "not known" by it.

## MUST 2. One case: a role that may change only lines of its own (RAN, W16)
The looker may correct "only lines it made itself", and has no right to make any. The program refuses each correction, so the tray never goes; the check says "nothing found". `person` in `config-blocks.ts` leaves out narrowings with `own`. **Cure:** such a role counts for that act only if it may also make those lines.

## MUST 3. One class: "stuck for ever", and an archive helps (RAN, S5 and S4)
Of six ordinary designs three are rightly not told (another link, a cancel by way of a pause, asking again), and S3 is told only for an optional box that does not say it is needed. Two are told as stuck, and people get out:
- **S5** the called-off shift is archived; then "End" succeeds. This is also design 30 of the first read: its "wrong" twin is not wrong. That pair has to go or change.
- **S4** the dig whose permit was refused is archived, and the permit after it. It never begins, but nobody is stuck. The right twins of W05 and W11 are told for the same reason.

**Cure:** in `waitsForEver`, for records that link here, ask `#gone`, which knows already whether they can be archived. I tried those two lines and took them out again: S5 holds, and of 104 tests in three files only pair 30 turns red (RAN). For S4 make it a hint: "only Archive is left". NOT CHECKED: whether the six told in our own 124 designs can be left by an archive too; look before they stay faults.

## SHOULD
- **W09** (RAN): a hoist lifts only stones above 40, and a stone's own save takes none above 30. Each check alone is fine; `domain` does not ask the linked type's checks. Not known, until it does.
- **W17** (RAN): a repair goes only while its mill is Agreed, and takes off a wheel that is held just then. Two links that always agree name the same mill; the check looks at each alone.
- **W18** (RAN): a total takes at most 2 lines, a check wants 3 (`rollups.maximumLines`: one line more is refused).
- **W19** (RAN, calendar taken away by hand): a moment that has to be filled in, in a company with no calendar: no record can be saved (`dateTimeFields.zoneSource`). The contract has `setUp` for this. NOT CHECKED: whether a new company can be without one.
- **Pricing** (READ): a percent off above 100, or more off than the line, refuses the save (`derivedDecimals.pricing`), and no hint says so.

## The quiet keys: 40 looked at, 8 wrong (7 RAN, 1 READ)
Wrong: the eight named above in backticks: today, field, expression, filter, relationId, maximumLines, zoneSource, pricing.
Right (READ, in the compiler, Customize or the program): step time, own code's today (it may stay undone); button repeat and message; numbering prefix, minimumDigits, scope, start, assignOn; field scale, classification, defaultSemantics, collation, defaultValue (no change of Customize writes one); a zone by record; `rollups.window` (same class as filter, no design made), `derivedTotals.expression`, absentAs; states.editing; withPrevious, onlyWhatItReads; noOther.stateIds; a workflow's fromStateId; a hidden column (it waits under "More"), layout required, sameName, editableStateIds; newBeside.asks; farDates.days; role choices; maximumResultCount. Two only shortly: `inputs.required` of a page's own button, `documentCategories.maxBytes`.

## The other designs
- Told, rightly: W07 (who says yes cannot open it), W13 (the first of a chain), W15 (what is copied never fits). W06, W10 and W11 are told, but for something else than I meant; W16 and W17 are W06 and W11 without that.
- I was wrong twice: W03 (a must that is worked out stays empty, and the program saves it) and W08 (lines by somebody who may not open their record are saved; NOT CHECKED on a page).
- W06 and W10, right ones, are told because an optional box does not say that it will be needed. That is the check's own rule, so I do not count it.
- NOT CHECKED: the full suite, the record's figures, anything in a browser, batches 293 to 295.
