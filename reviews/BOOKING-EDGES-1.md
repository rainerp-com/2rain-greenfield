Verdict: ACCEPT
adc670d0fd7644805505b825ba54a69db54ca4d2

BOOKING-EDGES-1, review round 9, a short read of a34a7aad2..adc670d0f only. The production code is that of 7e3381ce8; the three commits after it hold tests, two controls and the record. No blocking defect. The defect of round 8 is cured at its cause. Accepted for the code; the lane's last gates were still running (its record says so).

# Round 9
1. **Does "recorded" reach every rebuild, and nothing that judges the change being saved? Yes.**
   - `#compile` has five callers. The two ordinary ones in `#reproduce` (the chain, and the sections of a change set) say the word. Every rebuild goes through `#reproduce`: opening Customize, the start of a save, both reviews, approve, activate, the staff review's worker. The two platform upgrade calls use `replayCustomizationPatches`, which asks neither question. The save (~3322) does not say it, and starts at the new change.
   - Step cache: the key takes every field of the request except the per-step ones, so the word is in it by itself. A step compiled as recorded cannot serve a save, nor the other way round. The cache test has a case for it, green in my folder. Refusals are never stored.
   - The restart inside `applyCustomizationPatches` that forgets the word is reached only without it.
   - The compiler's own `mutualWaits` still looks at recorded changes, but leaves out the older kind of rule. Right.
2. **Can a caller outside set the word? No.** Only `#reproduce` writes it, as a constant. A change is read by strict schemas: my change with `recorded: true` in it was refused as "Unrecognized key". The service hands over the parsed change only as part of `chain`, never as fields of the request. Assistant, forms and preview call `applyCustomizationPatches` without the word, so they ask.
   - Listed, low: a draft saved under batch 259 and still waiting when this goes live is reviewed and approved without the question, once. It then stands like any older live change. A draft on an outdated parent is refused as before, so two drafts cannot meet that way.
   - Listed, low: the staff review's worker no longer asks these two questions of stored bytes. They are about design sense, not about rights.
3. **The three companies: yes.** My own three designs of round 8 through the real `compileChain`: all recorded, with an unrelated change after them, compile (13, 9 and 13 changes; round 8: refused at 12, 8 and 12). The unrelated change alone, saved on top of the recorded fault, compiles. The same faulty change SAVED is refused in the same words as before, all three. The lane's PostgreSQL tests go through save, review, approve, activate and a platform upgrade, and ask a person's and the assistant's draft; I read them, they do what they claim.
4. **`older-designs.json`: weakens nothing.** It is a new file in a new folder; no existing test lists or reads that folder. Used only by `older-designs.ts`. One soft spot: the roots are compared only while the shipped application is the same; when it changes, the PostgreSQL tests say so in a diagnostic and the unit test silently. The refusals are still checked then. The changed test at ~612 now rebuilds as the service does.
   - Controls: 5,775, each original exactly once. The two new ones each remove one question's exception, and their tests fail with "the company is locked out of Customize". CI: shard 271 added once, all 271 present once.
5. **What HAS-NOW-1 and batch 262 must know**
   - **FACTS-1 (a300525d5) carries the OLD text**: `mutualWaitProblem(authored)` and `openedStagesProblem(authored)` in `apply.ts`, both asked of recorded changes. It conflicts there and in `record-hold.ts`: take this branch's and GREEN-TAG-1's text whole. Taking FACTS-1's side brings the lock-out back. GREEN-TAG-1 (1b8b4aa90) already asks with `recorded`.
   - **Batch 261, BILL-TAKEN-1**: `unnamedTakenTotal` in `apply.ts` is asked under `checkLinksOnLastChange` alone, and its comment "A change already recorded is replayed as it is" is untrue, for the reason of round 8. It locks nobody out today, because "bill what was taken" is new in that same batch. As soon as the check becomes stricter it does. Put `!recorded &&` before it at the join; the merge is clean there, so nobody is told.
   - A new question for the change being saved goes behind `!recorded`, or after the compile by comparing with the live release, as READ-RIGHT-1 does. `historical` and `checkLinksOnLastChange` are not that word. A refusal in the compiler hits recorded changes always. HAS-NOW-1's "may this record finish?" belongs to the press, not to Customize, unless it follows this.
   - `recorded` is the last positional parameter of `applyCustomizationPatches` (8th) and `#compile` (11th). Another branch that adds a parameter there would shift it without a type error between booleans.
   - The stored roots hold under batch 261 (014ff4d43) and HAS-NOW-1 (38eda4fe9): all ten the same, measured. If they turn red at a join, live companies would be hit too: find the cause, do not write the file anew.
   - Shards: this branch's 270 and 271 meet other files of the same numbers in 260 and 261. On HAS-NOW-1 each already adds up to about 970 to 980 s of estimates. Give the three `booking-edges-recorded-*` files and `booking-edges-exchange-return` numbers of their own.
   - HAS-NOW-1 started at 7e3381ce8: all production code is there; merge the later tests, controls and record.

**The record must say:** round 9's gate counts (now "when the run ends"), and the waiting draft of point 2. The rest of round 9 is in it and true.

**Not verified in round 9:** PostgreSQL, browser, full CI. The first cache test (isolated compile process) does not start in my folder; the other five are green, as are the two changed tests of `booking-edges-order`. That the two new controls ran red I have from the record.

# Round 8 (at 2e6be0d88), for its answers and join notes; its blocking defect is cured
## The questions
1. **B1: right, both halves, both languages.** `takesAnew` and `record_hold_takes` agree; `record_unit_now` asks the open hold first. My own model, written apart from the lane's (255,000 walks, 9.2 million presses; exchanges, second exchanges, Return, cancel, moves by hand, merges, the customer's door): no record moved another unit than the one it has, no held unit came free, table and truth agree. Two rests, both low:
   - A record that has let go, with a later step on the unit: after a booking cancelled after an exchange, "Close" looks at the signed loader 1, not at loader 2. After Start again following a Return, it looks at loader 2, not 1. The review names the loader before the yes and nobody has it. The same rows can answer it: ask the newest closed hold of that link before the booking.
   - Started again while it still has the exchanged one: that one is let go and stays where it stands. The record says so.
2. **B2: right.** The review asks the same two checks as the state writer (older rules, then conditions), with the same reads. A refusal takes away the yes; at the press the page says the rule's words and all goes back. A "not booked" rule on that action is met only at the press, because the other unit is booked by then; it is said there and nothing is done.
3. **B3: right.** The seven name 0261, which is the live body. **Ruling 4: right**, also through a second exchange, and after a step that found the unit elsewhere.
4. **Small points: done.** Outcome checked; stage asked again under the lock; approval or a step of its own named as not pressable here; the first action this person may press; the control exists.
5. **GENERAL RULE.** Only the two questions of round 8 could meet something live before; cured in round 9. All others sit on blocks new here (`conditions`, `keeps`, `periodFrom`, answers in a list, a warning on a signature).
8. **Controls:** 5,773, each original exactly once; none of this packet's names a replaced body. The twelve new or changed ones break what they claim.

## Join notes for batch 262 (on 261)
- **Numbers:** FREIGHT-COST-1 has 0261 and RETURN-CREDIT-1 takes 0262, so 0260 and 0261 here become 0263 and 0264. With them move 31 controls: BOOKING-EDGES-1 14, X14-CUSTOMER-LINKS-S3 7, MERGE-RECORDS-1 5, CANCEL-EFFECTS-1 2, BOOKING-1, G19 and HOLD-EDIT-1 one each; `record-state-writers.test.ts`; words in comments and the record. Regenerate the schema snapshot, never merge it. Readers 176 to 178 are free.
- **Functions:** none of the others' migrations restates `booking_move_open`, `contact_decide` or `require_record_archivable`. STEPS-1 restates only `booking_apply`. GREEN-TAG-1 and FACTS-1 carry older copies of this packet's 0260 (as 0237 and 0255): drop them.
- **Merges clean and wrong, ONE-DOOR-1:** `approvalLinkedSteps` (new file, no conflict) reads the SIGNED link. After an exchange the approver reads and may open loader 1, and the approved End moves loader 2. It must ask `unitNow` with `takesAnew`, and the request must name what `stepDoes` answers (keeps or lets go). `linkedStepSentence`: keep both new sentences.
- **Goes red, not silent:** `fulfillment-lifecycle.ts` names moves now (reservations): give it `holdsNothing` in the census. SERVICE-DUE-1's new merge reason `due` stands in the same list as this packet's: keep both.
- 20 or more files conflict, among them `module-runtime-interpreter.ts`, `semantic-operation-gateway.ts`, `surface-composition.ts`, `projections.ts`, `linked-step.ts`. After the join compare the preview's order of checks with the state writer's.
- **STEPS-1:** `record_hold_takes`, `stagePutBy`, `stepOf` and `typeOf` read the first step over a link; they must read all.
- **GREEN-TAG-1:** its opening call compares the new record's link with the unit the opener HAS, so the new record must be made about `unitNow`, not the signed link, else it is refused after an exchange.
- **FACTS-1:** ask `unitNow` with `taking` false; its walk must know `keeps`.

## What comes next (question 7)
Nothing in the stored shape forces a second migration of the same rows. Closed rows stay, so "which unit it had last" and "since when" can be answered. A fourth source is one CHECK. A holder without a link (a person, a place) would need `relation_id` to become optional; only then the table changes.

