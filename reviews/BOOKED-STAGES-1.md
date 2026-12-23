Verdict: ACCEPT
54d3aff4c79134c638b7068bd5fbb05d9cbf3f33

Round 4, a short re-read. Read: the packet's own commits after 3a807bbce (346363e0e, feeb15226, and the two test commits 3ea3f13c3 and 54d3aff4c that came during the review).
In a folder of my own I compiled the packet's form twice (with and without stages, each with a price rule) and ran the old and the new warning side by side: every move, seven answers of the charge read, five designs. I also ran the limit's sentence on real drafts and counted every control's `original`. No test, control, browser or database was run. The two @@ lines of the record are still open, as announced.
In short: B3 is closed at the cause. There is no silent defect. The record's own words are not finished: see "Before BUILT".

## Blocking
None.

## B3 of round 3: closed (run)
- **Cancel contract** now always says "After this nothing more can be billed for this record: not time that falls due later, and not a draft invoice that is not issued yet." It does so for an amount of zero, a negative amount, an amount above zero (which stands before it), a charge that cannot be worked out, a failed read, a person who may not see amounts, and a page without a price quote. No figure is shown to a person who may not see it.
- **Time due later** and **a draft not issued** both arrive as 0.00 and get the sentence.
- **Later stage** (Cancelled, then "File" to Filed): said at Cancel contract, where the billing is lost; not said again at File.
- Other shapes: a stage after Closed that cannot be billed: said on the way there. A pause that can be resumed: not said. Approved straight to Closed: now "Generate charges after this", which is true (round 3's note).
- **Close, Approve, Revise, Change the contract:** same words as before, no new sentence.
- **Designs without the limit:** 56 of 56 answers equal, old against new. The move to its own file changed nothing else; no import is left over in `surface-runtime.ts`.
- `deadEnd` is the same search that writes the way on in Generate's refusal, so the warning and the refusal cannot disagree.

## Two things the change took away (not blocking)
- **Cancel quote and Cancel approved say less than in round 3.** The ruling says nothing changes there; two answers did. For a person who may not see amounts, "Whether everything is billed is not shown to you. After this nothing more can be billed" is now silence. For a charge that cannot be worked out, "After this nothing more can be billed for this record" is gone.
  Where it matters: a hire picked up an hour early, back, "Change the contract", then "Cancel quote". Its charge cannot be worked out, and the last press no longer says that it ends the billing.
  Cure, small: where the record could still come to a stage that is billed (`here && !here.deadEnd`) and `after.deadEnd`, keep round 3's two sentences.
- **The same loss in two presses is not said:** back early, 0.00 due, "Change the contract", "Cancel quote". The ruling leaves this out on purpose, because a fresh quote would then carry the sentence too. List it.

## The limit's own sentence (run)
- Limit set after a live price rule: "“Generate charges” keeps working in every stage until a price rule is drafted again." True: the operation then has no limit, and the next price rule (a second one too) gives it Contracted and Closed. After that nothing is said. Record and price rule in one new change: nothing said, rightly.
- Not said when the limit is taken away again: Generate then stays limited until a price rule is drafted. `bookingStatesChangeSentences` stops before the new line. It is the strict side, and Generate says so itself. One line would do.

## Before BUILT: the record's words (the lane is still in it)
- **"Bill lines" has NO choice of stages.** Round 3 and the ruling say that both buttons have one. That is wrong for this one: neither the Customize form nor the assistant can set it, so it bills in every stage, Cancelled included. "Bill clocked time" has one ("states in which time is approved": the record must then be in one of them); none ticked means every stage. This form drafts neither button. Claim 9 must say exactly that. The orchestrator should decide whether "Bill lines" gets the choice (the language already has it: `gate`).
- Because of these two buttons, "nothing more can be billed" is a little too strong on a record that has one. It errs on the careful side.
- Claim 10: "where the amount may not be shown, it says that" is no longer so. It now says only what is lost, and only at Cancel contract.
- Still missing from the ruling: "a step for corrections back into the booking stage stops charges while the unit is out" (OWED: STAGE-CORRECTION-1).
- Now untrue: "the owner uses a second computer with a spare passkey" and "The booking starts two minutes ahead" (one or two). Controls: 27, not 26.

## Not blocking, list them
- **A linked move:** when moving one record also moves another ("the same confirmation also moves the order from Contracted to Cancelled"), the confirmation names that move but not what is lost on the other record. The warning asks only about the record that was pressed. The deposit's warning has the same gap. Owed as a small packet of its own.
- The assistant's own confirmation still carries neither warning (round 3).
- Bookings in the journeys now start 45 to 105 seconds ahead. A very slow machine could press Hold after the start; that would be red, not wrongly green.

## Tests and controls
- The new tests fail without the fix: the old function gives nothing, or other words, in each of their cases (run). (a) back before the agreed end, (b) a draft not issued, a person without amounts, the later stage, and silence for Close, Change the contract and File.
- `bs1-cancelled-zero-untold` (new) removes the sentence for a zero amount and nothing else. Its two named tests are the ones that go red.
- `bs1-closed-unbilled-untold` and `bs1-cancelled-unbilled-untold` were moved to the new file and still break what they broke. The second one's claim ("says that it can no longer be billed") is now wider than its mutation, which only turns the advice into "or after this": reword the claim.
- 27 controls, each `original` once, each named test exists. The 3,627 controls of all packets on apps, packages and test files that I could open: each once. Those on migrations and scripts are untouched by these commits.
- The discovery walkthrough now gives its price rule the stages by hand (Reserved, Out, Returned, Invoiced); that is what the form's function works out for it.

## Join notes for BATCH-258 (257 read at 8226b1899; RETURN-PART-2 and GENERATE-POOL-1 not in it yet)
- **Reader 153 clashes silently.** 257 has operation readers 152, 153 (`DOCUMENT_SENDING`) and 155 (`STOCK_NUMBER`); RETURN-PART-2's 147 also needs a new one. Give `LOCKED_STAGE_OPERATION_READER` the next free one after those. The number stands in one line only (`locked-stages.ts:13`). Changed since round 3: EARLY-OUT-1's surface readers 153 and 154 do clash now, 154 with 257's `STOCK_NUMBERS_SURFACE_READER`.
- **Shards clash without a text conflict in the test files** (the number stands in line 1 of each). Limit 480 s for a shard. 252: 375 s from 257 and 470 s from here. 253: 330 s and 240 s. GENERATE-POOL-1 brings 360 s more to 252. Give this packet's eight files six numbers of its own after the last one in use, then `regen-shared` and `pack-postgres-shards --check`.
- **Text conflicts with 257 (tried):** `package.json`, `run-matrix.sh`, the count in `expected-red-live-target.test.ts` (1630 and 1659: count again), one import in `surface-runtime.ts`, and the text of `declareLifecycle` in `ai-draft-kinds.ts`: keep both halves, stages that lock and the stock numbers.
- **`settleSignedTerms` is `settleEditLimits`:** easier than round 3 said. Joined in memory with 257, BOOKING-EDGES-1 and GREEN-TAG-1, git renames every call, `guard-move.ts` included; no old name is left. Search for the old name once after the join, because a newer tip may add a call; the typecheck finds it too. SIGNED-MOVE-1's control names the function: keep this packet's re-pointed text.
- **GENERATE-POOL-1:** joins by itself in code. `refuseChargeStage` reads on the press's own connection, before the lent reads begin; the quote and its fence take the new forms. The warning reads before any transaction, so nothing nests. Test: Generate with a stage limit, and the confirmation of Cancel contract, each with `onPoolOfOne`.
- **MARK-SENT-1:** no clash with the lock. "Mark as sent" exists only on types with an Issue, writes its own table, and changes neither fields nor revision of the document. This form's record has no such button; its invoice, made while the record is Contracted, can be marked while the record is locked or Closed, and marking does not make a draft stale. Test: mark the invoice of a closed record.
- **LOT-SERIAL-2 and the stock boxes:** the form takes its stock member from `draftSlotStock`, which now adds the unit's own number (its Name). So the form's drafted bytes with stock change, and form, assistant and rebuild stay equal. Two things to do: the form's stock sentence must say that an item followed by lot or serial number moves under the unit's Name; and run `owner-clicks-contract-stock` once with a numbered item whose number is the unit's Name, and once with another name (refused in words at Hand over). BOOKED-NUMBER-1 stays owed.
- **CUSTOMIZE-OPEN-1:** as in round 3: `contract-draft.ts` works out every list, twice in a Preview; ask for the document lists alone and time it with ten types. `oncePerRelease` does not help there, because the design is still being changed.
- **SCHED-3A:** a run without a person confirms nothing, so it reads no warning, and Generate refuses it today. When BILL-RUN-A allows it, the stage limit holds (same executor).
- **RETURN-PART-2:** its conflicts here are imports and shared lists of batches 255 and 256; they are settled when it joins 257.
- **BOOKING-EDGES-1 and GREEN-TAG-1, dangerous:** both rewrite `heldWarning` in `surface-runtime.ts` (now with an `operationId`). Taking their side whole loses this packet's warning. The result must hold three parts: what the owner wants looked at, money held, not billed. A stage both `editableIn` and `locked` is refused, in both orders.
- **BILL-AT-CAP-1, dangerous:** `CHARGE_STOPS` gets the stage limit as one entry (without its own "Nothing was drafted.", which is put before it there), and the second call goes. But the same place answers the charge so far. Then Cancel quote, on every fresh quote, would say "What is not billed yet could not be worked out: Nothing was drafted. Charges are generated only while ...", and the figure of 45.00 would be gone. Give the reads a flag so that the warning still gets its figure. The test "Generate and Change the contract at the same moment" (Cancel quote, CAD 45.00) must stay as it is and shows it. At Cancel contract nothing changes: that stage is billed.
- **RATE-START-1:** as in round 3: conflicts in `billing-generate.ts`, `billing.ts`, `booked-record-draft.ts`; keep `refuseChargedBefore` of 256 and `refuseChargeStage`; its new refusal is no edit of the record.
- **EARLY-OUT-1:** one import in `billing-generate.ts`, one in `booked-record-draft.ts`. `hoursNotBillable` must skip `early` for a plan with `earlyHandOver`; `billing.returnedBeforeStart` goes into `EDITS_RECORD`; "not billed until the unit is back" leaves the record. The money journey and the first test of `booked-stages-billing` rest on the refusal: their price rule must keep "ask".
- After the join run: `booked-stages`, `-lock`, `-billing`, the four journeys, `document-sends*`, `generate-pool`, `charge-so-far*`, `billing-binding-possession`, `rate-card*`, `stock-tracking-units`, `test/unit/booked-record-draft`, `locked-stages`, and the 27 controls.

## Not verified
Every PostgreSQL and browser result, all controls red and restored, the typecheck and build at this tip, the journeys' times, full CI. That 30 sign-in requests are enough for the deposit journey at one computer is the lane's claim. The joins were computed in memory and read at the lines named; no joined tree was compiled.
