Verdict: REVISE
3e4d2b25c13e574804c20bb0faf30a3a207e6ad9

Read only; nothing was run. The direction is right: the block that exists is widened, unknown always asks, a passage ends old yeses, a go-live lets nothing through. Seven musts, each with a small cure. Put them in the record and go on; the code read checks them, no second design read is needed.
Short names: MA = `packages/postgres-provider/src/move-approval.ts`, SVC = `move-approval-service.ts`, AA = `approved-amount.ts` beside it.

## Musts
1. **What a yes covers: the default is the wrong way round.** Today the image holds the whole record, every line and every file (MA `moveApprovalImage`), so nothing changes after a yes. In the design a step with a condition covers only what it reads, unless a box is ticked. Harm: "country is not ours" and "total above 10,000" both stand; somebody changes the payee, the delivery address, a price and a quantity that keep the total, or swaps the file, and presses. Nobody is asked, and a company that never thought about it does not know.
   **Ruling, one rule for every step:**
   - A step covers the whole record with its lines and files, as today. Point 3 of the order ("the others stand") is a tick on the step: "This yes stays when something else on the record changes."
   - Stored so that what is left out is the safe one: `onlyWhatItReads: true`, not `wholeRecord`. A draft of the assistant that forgets it is then safe.
   - Under the tick the form names it: "It then covers only: country of the customer, total. Everything else, also who is paid, the address, prices and files, can change without asking this step again." If no step without a condition covers the whole record, the review says: "After the last yes these things can change and nobody is asked."
   - Even with the tick a yes covers WHICH record a link names, not only the value read there: another customer in the same country is another customer (a `path` operand of `condition.ts` gives the value alone).
   - A yes to a step that cannot be told always covers the whole record. Else "cannot be told" stays the same value: one line without a price is approved with a reason, five more are added, and the yes stands.

2. **After the action, a step that was not needed is not held. Today it is.** The design refuses a later save only when it changes what an ASKED step read. Shop asked, books skipped at 9,400.00, action done, a line raises the total to 50,000.00: no asked step read the total, so it is saved and the books never see it. Today both cases are held: `given.approved ? same(given, now) : needsNobody(move, now)` (AA, `keepApprovedAmount`).
   **Ruling:** the press answers every step's condition again under the record's lock (write this sentence into the design; it only says that values are read once) and keeps the outcome of every step, asked or not. Afterwards: what a step with a used yes read stays as it was; what a step that was not needed read may change only while that step is still not needed. Unknown counts as needed.
   The hold must be named under "Stored" and in the build list: `movesByAmount` takes only approvals with an `amount`, and `move_approval_standing` (0373) gives back only an amount and a currency, so new steps would pass both unseen. The same holds for the check before a bill or an order is made from the record (`requireAmountAsApproved`) and for the link a value is read through (`requireAmountLinkKept`).

3. **"One person may give several steps" must not let the asker in.** Steps of one approval can now be asked by different people: A asked step 1 and it stands, B asks step 2 again, and step 3 is then written in B's name (`move_approval_next_step` copies the asker of the yes just given). Only `move_approval_had_part` keeps A from giving step 3. If the tick switches that function off, A approves what A asked for.
   **Ruling:** the tick lifts only "has given another step". "Has asked for a step that waits or stands" keeps refusing, with the sole owner as today. A control for it.

4. **A withdrawn request would block for good, or the withdrawal itself fails.** The status words stay, so a withdrawn row is still PENDING or APPROVED. Three functions that are not on the list of restated ones meet it:
   - `record_move_approvals_immutable` (0222) refuses PENDING to PENDING. So the trigger's own update fails, and with it every change of stage of a record with a waiting request.
   - `lines_move_facts` (0360) counts PENDING and APPROVED: the lines of that record can never be moved again, and nobody can clear it, because the request is in no list to send back.
   - `link_rests` (0353) goes on telling that an approval waits.
   **Ruling:** restate all three. The first allows `withdrawn_at` from empty to a moment, once, with nothing else changed, and refuses a decision or a use of a withdrawn row. One test lists every function that reads this table, so the next one is not forgotten.

5. **The list with 10,000 waiting is not "one statement and a filtered index".** `move_approval_other_step` is a function with its own `search_path`, so PostgreSQL does not open it up: `instead`, `step_free`, `gives_way` and `next_step` read the whole table for each request that has a step. SOURCES-MORE-1 says so itself ("compares each waiting request with every one ever made") and measured 500. Every request of the new block has a step: 10,000 waiting is at least 100 million comparisons, and each press grows slower with the history too (`consume` asks `stands`, which asks `gives_way`).
   **Ruling:** these functions first find the rows of the same tenant, environment, record type and record through an index, and only then ask whether it is another step. Measured with 10,000 waiting requests that HAVE steps, 100,000 old ones beside them, for a person who may decide; and one press on the same data.

6. **Putting on new steps silently takes off the check of a line over its limit.** `putSteps` (`customization/src/apply/approval.ts`) deletes `lines` whenever the new change does not carry it. The table of refusals speaks of amounts only. A company that adds "supplier's country is not ours" to Issue of a bill loses the comparison with the order's price, and nothing says so.
   **Ruling:** "older or new, never both" is bearable for amounts, since a condition says the same. For the line limit a company does need both, and a supplier's bill is exactly the place. Best: let `lines` be the first step of the new form as it is of the older one; the binding (`over`) exists. If not in this packet: refuse in words ("This approval also asks when a line is above its limit. Steps cannot hold that yet; take that off first if you want steps instead"), and file it as the next slice.

7. **What a hidden value gives away.** The design hides the value and the answer. Not covered:
   - `withoutFigures` in SVC takes out `amount` and `over` and passes every other key on. The condition in words, the values shown and the reason would sit in the same object and go out to somebody who may not read them.
   - "Not needed", "asked because it cannot be told: the linked customer is archived", and a limit such as "margin below 20 %" each tell the answer or the value's range.
   - Who sees the table? Today a request is told to who asked, who may decide and who holds the Approve right (`move_approval_worklist`), not to everybody who may read the record.
   **Ruling:** the table is told to exactly those people and to who may press the action, nobody else. For each step the server sends either all of it, or, if the person may not read one of its fields, linked types or totals: the step's number, who approves, and "This step goes by something you may not see", with a state only once a request was made. Keys are allowed by name, never "everything but". The same for the refusal at the press, the list, the notice and the file.

## Checked and found right
- Request, decision, press and every stage writer hold the record's row first, then the approval rows: the trigger adds no new order of locks. Two yeses in one round: the second waits and reads the first. A press uses all or none (savepoint in MA).
- Linked record changed after the yes: the press reads it again, so the step is asked again; after the press nothing is held, and the design says so.
- Release and fence are bound, so a changed design revives no yes. Rows that wait at the migration keep their digests, index and branches, as long as `other_step` keeps the equal image for older steps.
- RULE ZERO: any type with actions, one condition language, by hand and by draft, taken off again; nothing names a type or a field. Splitting below an amount is outside this packet.

## Small points
1. "Same callers" is not one list: `worklist` and `rows` are granted to `north_star_module_runtime` only, `other_step`, `had_part` and `gives_way` to nobody. Say it per function; a function dropped and made again loses its grants.
2. "An amount is simply a condition on a total" is not quite so: today an amount below zero counts by its size (`approval-amount.ts`), so a credit of 12,000 asks. "Total above 10,000" would skip it. Offer "by its size" for totals, or let the form say it.
3. "By whatever action": purchase and sales orders are closed and reopened without a named move (`purchasing-order-lifecycle.ts`, `settlement-capability-executor.ts`). As far as I can see no approved action starts from the stages they lead to today, so nothing comes back; a test should hold that.
4. The go-live warning "nobody can decide" should also count a role whose people may not read what the step goes by: they are named as able to answer and are all refused.
5. A waiting request of a step that is no longer needed should be withdrawn at the next request; else it stays in somebody's list.
6. Somebody whose own yes still stands and who asks for another step loses that yes. If nobody else can give it, the record is stuck: say before the press "Let somebody else ask."
7. The day itself is no part of what a yes covers; else every yes to a condition with "today" ends at midnight.
8. The trigger only fires for `kind = 'transitioned'`, so an import of new records pays nothing.
