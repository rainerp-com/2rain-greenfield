Verdict: REVISE
aa7f039e73563af02022917a671bdf8360995d46

READ-RIGHT-1, round 2 (round 1: READ-RIGHT-1.r1.md). Own commits after 68e2f6c6f, and the merge of BATCH-260 6164924a7.
Both defects of round 1 are repaired. One defect is left, in the one compiler check that stayed.

## Blocking defect
1. A company whose live changes once named an approver who may not read the record can never change its application
   again, also after the role was given the read.
   Where: packages/compiler/src/move-approvals.ts:178-210 (namedApproverProblem), asked at compiler.ts:1008.
   It is true that no page load asks it. But every save in Customize first builds ALL recorded live changes again,
   step by step, with today's compiler: customization-service.ts:3312 (#draft) -> #reproduce (6406) -> #compile ->
   sandbox-chain.ts. The recorded step that named the approver is now refused, so #reproduce throws (6502-6506)
   before it looks at the new change. The same call stands before a review and an approval (3993, 4659, 5346) and
   before a platform upgrade (1743). The step cache does not help: it is empty after the install.
   Shown with the packet's own Visit, seven changes through Customize: 1 the Visit, 2 its calendar, 3 "edits of
   lines need an approval", 4 a role Dispatcher (approve and bookings, not read), 5 Dispatcher named as approver,
   6 the read added to Dispatcher, 7 a field. The base (6164924a7) compiles all seven. This code:
   - live at 5: the chain is refused at change 5. So "add the read to the role" cannot be saved, although change 6
     by itself, on the stored step 5, compiles to the recorded root.
   - live at 6 or 7: refused at change 5 too, although the live design is right and nobody lacks anything.
   What the owner reads: CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE, "the compiler refused the customized application".
   The useful sentence ("Add it to the role first") is dropped at 6502-6506, and could not be followed anyway.
   The only way back is to roll back the latest change, if the naming was the latest.
   So claim 7 of the record ("stops the next publish until the role has it") is not true: it stops all of them.
   Fix: hold only what is being saved NOW to the new rule, never what is recorded. For example: compile keeps the
   base's acceptance (a role that holds what the old check asked, or the new read, compiles), and #draft and the
   form ask the new rule of the resulting design and say its sentence. Bytes do not move either way.
   Test that would catch it: these seven changes with their roots stored from the base; `compileChain` of
   sandbox-chain.ts gives every root back; saving change 6 on live 5 is accepted; naming such a role in a NEW change
   is still refused, in words; any other change on live 5 says what to add. One control that puts the check back.
   The test "only what saves a design asks..." looks at who calls the compiler, not at #reproduce: correct it.

## The questions
1. The five picks have the base's blob, byte for byte (same git blob at d391197d1, 6164924a7 and aa7f039e7). No other
   changed function is compared with a stored release: recordReadQuery is called only by move-approvals, the draft
   form, and at run time (approvals, charge so far, labels, assistant, a guard's title). Own runs, both directions:
   a booked Visit as cost object is admitted base -> packet, packet -> base, and the release I stored in round 1
   opens. Bytes are equal but for the random view IDs. Steps 1 to 4 and step 6 of the chain above have equal roots.
2. Load, activation, rollback, registration and release verification do not compile and do not ask it. Pages open,
   and the Customize page too. The next save: see the defect.
3. stored-release-reads.test.ts catches a new pick by somebody who does not know the packet, in all five engines, for
   a booked type and for the customer; its first test proves that the designs meet a second query. The fixture is
   honest: I made it again with the code of 6164924a7 (no packet code), and with this code; all four designs have the
   same root, reads and changes as the committed file. Two weak points, not blocking:
   - The upkeep text is wrong. "Run it on the commit BEFORE that change" stores the old root again, so the root test
     stays red after the change. Right: after a purposeful change run it on the NEW commit and accept only `releaseRoot`
     (and `chain`); a line of `reads` may change only behind a reader rung. As soon as the shipped application changes,
     the roots are not compared at all, only a diagnostic says so: say "make it again in that batch".
   - refusedAtLoad copies the loader's three comparisons by hand; a fourth in the loader is not seen.
4. Sentences: the author's own read is asked for every type a sentence names, a type without an answer is not named,
   and the control bites. "Ask the assistant in Customize to take the approval off" exists and is tested.
   "Add it to the role first" is a true way out only after the fix above.
5. The merge lost nothing: for every source and test file the packet's change against its old base equals its change
   against 6164924a7; only ci.yml and package.json differ, as they must. Six controls, genuine by reading; each
   original stands exactly once, also in the 163 manifests that touch the packet's files.
6. Joining 260 now instead of 261: no reason against it once the defect is fixed. Trial merges with today's 260
   (a6a467094), RETURN-CREDIT-1, SERVICE-DUE-1, FREIGHT-COST-1 and TOTALS-SHOWN-1 conflict only in ci.yml,
   package.json and reachability-producers.ts. PART-FOR-JOB-1 and TOTALS-SHOWN-1 are already in 260.

## Join notes the record lacks
- FREIGHT-COST-1, 0260_stock_cost_additions.sql, stock_cost_reads: "may read" is ANY granted plain get of the type.
  On a booked record type the bookings right shows its name and number there. Its own packet or the join asks the
  query that the create reads back. This is the one new place that gives sight by the wrong right.
- STEPS-1, surface-composition.ts stepDraftPages: takes the first record page of the drafted type, under the viewer's
  own right. Gives no sight; at worst too strict. Conflict in runtime approval-linked-step.ts as the record says.
- BOOKING-EDGES-1, GREEN-TAG-1, FACTS-1: booking-task.ts still takes the first plain get (the record names it).
- INVOICE-WORDS-1: no new pick; its many conflicts come from 260, not from this packet.
- RETURN-CREDIT-1, SERVICE-DUE-1, PART-FOR-JOB-1, TOTALS-SHOWN-1: no new pick by position or spelling.
- A packet that makes any compile check STRICTER has the defect above. Worth a line in the kernel map.

## Not verified
- No PostgreSQL, browser or control was run. The packet's two unit files pass here, 18 of 18.
- The defect was run on the real chain compiler (compileChain) with a chain stored by the base; the service's way to
  it was read, not played on PostgreSQL. The same for a platform upgrade.
- stored-release-reads.test.ts passes 6 of 6 on my text joins with BATCH-260 a6a467094 and with RETURN-CREDIT-1; it was not
  run on the joins with SERVICE-DUE-1 and FREIGHT-COST-1. No join was type checked or built.
