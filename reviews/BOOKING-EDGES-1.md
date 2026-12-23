Verdict: REVISE
2e6be0d882d661be699980f946514795dbde8c45

BOOKING-EDGES-1, review round 8. Read: the lane's own commits since 8860a7cab, and by meaning the whole packet for the GENERAL RULE. One blocking defect, in Customize. The booking part (B1, B2, B3, ruling 4, the small points) is right.

## Blocking
**1. A company with an older design is locked out of Customize for ever (GENERAL RULE).**
Two new refusals look at recorded changes too, not only at the one being saved.
- `customization-service.ts` `#reproduce` rebuilds every recorded change through `#compile` (~6486). `compileChain` compiles every prefix, so each recorded change is once the LAST one. `#compile` never sets `historical`, so `checkLinksOnLastChange` is true for all of them. A comment in `apply.ts` says "a stored change is replayed as it was accepted"; that is not what the service does.
- (a) `undecidedSteps` (`apply.ts` ~280). Example: a repair shop on batch 259 has loaders with In repair and In paint, "To paint" on the job also does "Paint" on the loader, and last the owner chose both stages as "cannot be booked". Batch 259 accepted that. After this packet every next save answers `CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE`, caused by "This changes what an action in use does: To paint ... Say yes or no for it".
- (b) `mutualWaits` (`apply.ts` ~329), asked without any flag. Example: "Close" on a job waits for the visit to be Finished, "Finish" on a visit waits for the job to be Closed. An owner made that by mistake with the older rule. The recorded second rule is refused at its own prefix, also when the design was put right later. The same with "Ready" waiting for Available while "Hand back" is what brings it back.
- Measured: the three companies above, each with one unrelated change after it, sent to the real `compileChain` exactly as the service sends them. Base 9a92a6bd8: all compiled (13, 9 and 13 changes). This packet: refused at change 12 of 13, 8 of 9, 12 of 13. The replay of a platform upgrade (`replayCustomizationPatches`) accepts all three.
- Why the tests miss it: `booking-edges-order.test.ts` ~612 replays the stored list with the check OFF and only the next change with it on.
- The way out: only `#reproduce` hands over recorded acknowledgements (`pins`), so it knows. Send a word of its own ("recorded") from there through `SandboxRequest` and `compileCustomizationCandidate` to `applyCustomizationPatches`, and ask both questions only without it. Do not reuse `historical`: it also changes the acknowledgement and an older link check. The step cache must take the word into its key, or skip it. The compiler's own `mutualWaits` leaves the older kind out and is right.
- Red first: these three lineages through the service on PostgreSQL (each root comes back, an unrelated change is accepted, a NEW list or rule of that kind is still refused in words), one control for (a), one for (b).

## The questions
1. **B1: right, both halves, both languages.** `takesAnew` and `record_hold_takes` agree; `record_unit_now` asks the open hold first. My own model, written apart from the lane's (255,000 walks, 9.2 million presses; exchanges, second exchanges, Return, cancel, moves by hand, merges, the customer's door): no record moved another unit than the one it has, no held unit came free, table and truth agree. Two rests, both low:
   - A record that has let go, with a later step on the unit: after a booking cancelled after an exchange, "Close" looks at the signed loader 1, not at loader 2. After Start again following a Return, it looks at loader 2, not 1. The review names the loader before the yes and nobody has it. The same rows can answer it: ask the newest closed hold of that link before the booking.
   - Started again while it still has the exchanged one: that one is let go and stays where it stands. The record says so.
2. **B2: right.** The review asks the same two checks as the state writer (older rules, then conditions), with the same reads. A refusal takes away the yes; at the press the page says the rule's words and all goes back. A "not booked" rule on that action is met only at the press, because the other unit is booked by then; it is said there and nothing is done.
3. **B3: right.** The seven name 0261, which is the live body. **Ruling 4: right**, also through a second exchange, and after a step that found the unit elsewhere.
4. **Small points: done.** Outcome checked; stage asked again under the lock; approval or a step of its own named as not pressable here; the first action this person may press; the control exists.
5. **GENERAL RULE.** New refusals about things that could be live before: only (a) and (b) above. All others sit on blocks new here (`conditions`, `keeps`, `periodFrom`, answers in a list, a warning on a signature).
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

## What the record must say
- Take back "A list that was live before round 6 is replayed as it was accepted" and "A company with only the older kind of rule live is not stopped from other changes" until the defect is cured; then say how it is proven.
- The two low rests of point 1.

## Not verified
PostgreSQL, browser and full CI (the lane's gates run; the placeholders are expected). The lock-out was measured in `compileChain`, not through the service's own page. Unit files run by me: `unit-exchange-page`, `merge-points-at`, `three-in-one-setup` green; `linked-step-move` 15 of 16, the last one because the isolated compile process does not start in my folder. `record-hold-model` was read, not run.
