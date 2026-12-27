Verdict: REVISE
d621bd969d9fa34dd49f4b01587bb4cc6b5384c9 (base 8ff7509bbbaf417c9287dfcc8011651901f7ef05)
Read so far (code, not run): record, brief, rulings, design read 7b850d259; page-part-answers.ts, engine-answers/* (all), record-parts.ts, page-entries.ts, record-part-defaults.ts, engine-source-shape.ts, engine-figure-read.ts, engine-source-reads.ts, rowsOfRecord with its rights, engine-rests.ts, readRowsOf, layout-revision.ts, layout.ts, known-for-page.ts, 0380; the added lines of component-registry, surface-runtime, targets, render, projections, staff-review-kinds, layout-admission; the withheld paths of ledger_record_pl, ledger_may_read, charge-so-far, who-has, ordered-for (parts), time entries.
Not read: the other files of the source-shape (*-source.ts) beyond their `stays`; customize-screen.ts only in part; upgrade-replay.ts; ai-draft only as a diff; the moved PostgreSQL tests one by one (three unit files sampled); the budget test; workflow and shard changes; whether each press in the "Protective notices" table really says its sentence; the 0379 text line by line; everything from BUTTON-ACTS-1 or SMART-LIST-1 only.

## Blocking
1. A MISSING RIGHT IS TOLD AS NOTHING, on the money and hours parts a company placed. It is blocking point 7 of the design read ("a part the company placed says the last two, in the same words"), cured for supply only; the record says "Never told as nothing".
 a. Profit and loss: apps/web/src/engine-answers/costing.ts:492 `if (!record.costObjectProfitAndLoss) return []`. For whoever may not read the ledger, ledger_record_pl returns NULL (0231:666), and ledger-cost-object-read.ts then leaves the property out. So all its entries are silent, also Labour, Invoiced and Ordered, which have words of their own for a missing right. `withheld` comes from SQL only for figures that are incomplete or do not tie; and then only "months" speaks (costing.ts:196), so a part with "Margin" or "By account" alone can again say nothing.
 b. Charge so far: engine-answers/billing.ts:50-60, `withheld` without overBilled -> [].
 c. Time: surface-composition.ts:2512 answers undefined on a policy denial; engine-answers/time.ts:115 makes [] of it.
 HOW IT GOES WRONG: a repair shop makes a part "How did it go" with Hours and Result (120.00 + 80.00 against 150.00 = -50.00). Ben may read time, not the ledger. He should read 2.00 h and "not shown to you"; he reads 2.00 h and nothing more. With a part of Result alone, or Charge so far alone, the whole part is missing, exactly as on a record without any cost or charge.
 WHY THE TESTS ARE GREEN: test/unit/record-parts.test.ts:858 hands costAnswers `{status:'withheld'}` for the technician, which the database does not give for a missing right. The PostgreSQL proof takes away the right to linked records only (page:linked).
 SMALLEST CURE: these three readers answer notTold(source,'withheld') for each wanted source when a company is chosen and the right is missing. A page nobody arranged stays as it is, because renderKnownPart keeps an unplaced `withheld` quiet. Proof: the technician without the ledger right, and one without the Time read, on PostgreSQL, with and without anything posted: the same words.

## Filed (not blocking)
- A button placed in a part is drawn only when the part has something to say (component-registry.ts:7247-7259): put in "Ordered for this record" it is missing while nothing is ordered. Draw it whenever the part shows, or say so where the place is chosen.
- Taking a part off makes its button idle; neither the approver's text (render.ts) nor the list of buttons (customize-screen.ts, `o.idle` only) says that. Say it in both.
- A placed part over an engine's list says nothing while several companies are chosen (engineRows, `!company` -> null); figures and linked rows say "Choose a company".
- A placed list source whose engine was turned off says "Not shown to you." to everybody (allowed() -> null); it should be idle.
- "Billed too much so far" speaks only to who may NOT see the amounts; with "Charge so far" taken off, who may see them reads nothing there.
- A condition on the company's day hides its part without a word when that day cannot be read (partShows: unknown -> 'no').

## Looked at and found right
- Other record or company: linked rows are narrowed by the database and the applied scope is checked; engine rows are narrowed again in SQL; figures by record ID in one company, after the rights to all they rest on; an amount goes with its currency.
- Old designs: no bytes change; the first edit writes the shown order with every default as a part (known and composed are set in targets.ts for Customize and the assistant); stored changes apply from their own bytes.
- Warnings no press says stay (`stays`), both for Customize and the assistant. Fields, sections, progress and tables cannot be taken off.
- 0380 closes the three kinds for signed-in staff. No new SECURITY DEFINER function.
- RULE ZERO: no page, engine or trade is named by the renderer or the shared reads; the defaults are data. The branch changes no starter design. `at.beside` (time, bookings) is still a private hand-over from the page: debt.

## Open question for the same cure (not proven)
- "Returned, credit expected" (stock.ts, creditsWaiting): supplier-credits-waiting.ts reads a NULL from the database as "nothing waits". I did not trace whether NULL can also mean a missing right there; check it with point 1.
