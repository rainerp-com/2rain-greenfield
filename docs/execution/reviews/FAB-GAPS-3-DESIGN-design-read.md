VERDICT: BUILD WITH AMENDMENTS (22 numbered amendments in section 4; F1, F2, F3 build after amendments 1-7; F4-F8 build only after 8-22)

PLAIN-LANGUAGE SUMMARY (for the owner)
The plan is sound and uses general building blocks, not fabrication screens. Its first four pieces give a fab shop project totals that survive a time clock, approved-only change orders and actual hours.
It does not yet give billing end to end: the Bill form, the assistant entry for Bill and one invoice per project sit in other work (X5 slices 3 and 4), and labour cost in money is not in the plan at all.
Four money pieces need fixes before building: billing clocked time can bill hand-corrected hours nobody approved, parts cost can show to staff before the "who sees cost" rule exists, and "parts at cost" reverses a decision you already accepted.
Nothing needs a redesign; the lane applies the numbered amendments first.

Read of: origin/packet/FAB-GAPS-3-DESIGN 6fb88a7a9 (docs/design-notes/FAB-GAPS-3.md, docs/execution/packets/FAB-GAPS-3-DESIGN.md), against origin/main aae9fe1a0 and AGENTS.md on main. Docs only; nothing edited.

======================================================================
1. CITATION SPOT-CHECK AGAINST origin/main (16 checked; 2 wrong, 3 off by a line or two)
======================================================================
 1. Base aae9fe1a, migration top 0137: CORRECT (0137_booking_start_guard.sql is last).
 2. filtered-aggregates.ts:162-260 directlyWrittenEntityIds: OFF BY ONE. Doc comment 160-175, function 176-261. The described behaviour (permission resource + read-back source -> whole module -> relation closure -> open items) is exactly what the code does.
 3. filtered-aggregates.ts:369 (childFields lookup in bindAggregateFilter): CORRECT (function at 356, lookup at 369).
 4. filtered-aggregates.ts:44-47 (child transition under a filtered aggregate locks the parent): OFF BY TWO (comment is 42-46; line 47 is blank).
 5. customization/src/apply/derived-value.ts:256 "No field ... to filter on.": CORRECT.
 6. canonical-model/src/normalize.ts:2306-2315 (parent topology rule): CORRECT (CANON_RELATION_PARENT_TOPOLOGY_INVALID; matches A04's text).
 7. customization/src/apply/line-stock.ts:87 costLater: CORRECT for the sentence; the refusal itself is at 193-194 (the lane edits there).
 8. db/migrations 0133:398-422 time_entries_for_record: CORRECT, exact.
 9. db/migrations 0101:20-32 inventory_cost_components revoked from runtime roles: OFF BY ONE (table 20-30, RLS 31-32, the REVOKE is line 33).
10. Capability IDs northstar.time:capability.entries and northstar.worklog:capability.entries: CORRECT (time-clock.ts:15, work-log.ts:18).
11. "TIME-CLOCK Q12" (closed entries only, not void): WRONG. TIME-CLOCK.md on main has Q1-Q11 only; there is no Q12.
12. "not open, not void": WRONG AS A CLAIM ABOUT MAIN. 0133 allows state 'open' or 'closed' only and cause clockIn/clockOut only. Void, correct, add and approve are TIME-CLOCK slices 2 and 5, not built.
13. X5 "lines.kind 'feed' is reserved, unused": CORRECT (X5-DOCGEN.md:114, a comment only).
14. X5-DOCGEN section 9.2 route 1, feeding rule N7, no time_invoice_sources, `invoiced` operand with notIssued: CORRECT (X5-DOCGEN.md:302-306, 469-493).
15. PARTS-FROM-STOCK section 10 slice 3 "With cost", L9, L12: CORRECT (lines 545, 415, 418).
16. "% of plan uses FAB-GAPS-2's divide" and "rows 5, 11, 12 were closed by FAB-GAPS-2": NOT ON MAIN. derived-value.ts on main has no divide; the audit and fab-project-discovery.test.ts exist only on origin/packet/FAB-GAPS-2.
Also confirmed: declaredAggregateWrite is custody-only (custody.ts:7-22); docgen has ONE capability ID for create and bill (document-generation.ts:32); line fill is northstar.runtime:capability.line-fill and names a targetLineEntity (line-fill.ts:12-16); rollups are materialize 'onRead' with a required relationId (derived-value.ts:176-186); targets.ts already has timeEntries: TimeEntriesOffer[] with `declared` (118-131); time_entries_for_record RAISES timeClock.readRefused when the viewer lacks the permission (0133:402).
Not verified: the content of ROLLUPS-S1 beyond its file list (136 commits ahead of main, touching filtered-aggregates.ts, derived-value.ts, line-table.ts, targets.ts, module-runtime-interpreter.ts, reader-rungs.ts); BILLING-RULES A9 / door R8, CROSS-RECORD section 2.3 and SHIFTS (branches only, not read).

======================================================================
2. IS EACH SLICE BUILDABLE AS WRITTEN?
======================================================================
F1 capability insert table (row 2): YES after amendments 1-4. Cause is real and correctly diagnosed. Size M is right. Not Critical by pathspec, and the two controls are the right kind. Two defects: the table is keyed by capability ID but docgen create and bill share one ID; and leaving line fill "unknown" re-creates row 2 for any shop that fills material lines from a template.
F2 total by stage (row 10): YES after amendments 5-6. Grounded (derived-value.ts:256, filtered-aggregates.ts:369). S-M is right. The lock claim rests on every child state change going through the generic transition; that must be proven, not asserted, because F2 lets a validation read a stage total.
F3 steer to Phase-as-record (row 1): YES as written, size S, truly independent. It is the right call: generic, no nested lines. Needs ROLLUPS-S1 merged for the apply refusal.
F4 time-entry total (row 6): NOT as written; yes after 8-12. Critical tier correct, one migration correct. But the model function raises instead of withholding, "one record per get" is false for the project roll-up, the rounding of the roll-up is unstated, and the "void / approvedOnly" language describes tables main does not have.
F5 stock with cost (row 7): YES after 13. It is an already-designed slice (PARTS slice 3), Critical tier correct, no migration plausible. It shows cost in the take review before any cost-visibility permission exists.
F6 stock-taken total (row 7): YES after 10, 12, 14. Size L and Critical (money, permission) correct. Serial after F4 is correct. "Whichever slice lands first mints readCost" is not buildable as an instruction.
F7 Bill clocked time (row 9): NOT as written; yes after 15-20. Route is the accepted one (X5 section 9.2). Critical (money) correct. Missing: its own F1 classification, where the fed-once index lives, how a line table becomes server-only, a rung, the stated-bound rule from TIME-CLOCK, and a stale-line guard. Dependency on TIME-CLOCK slice 2 is unstated.
F8 parts priced from cost (row 9): NOT as written. "No migration" is wrong (frozen cost is in a table revoked from runtime, 0101:33), it has no form or drafter, and it reverses PARTS door D4 without saying so. Hold until the owner answers Q3 with D4 in front of them.

Order and parallel claims:
- F1 -> F2 -> F4 -> F6 serial: correct.
- "F3 parallel with everything": TRUE (drafter guidance and the line-table form only), provided ROLLUPS-S1 is merged.
- "F7 parallel with F4": FALSE as written. Both add a time-block catalog to targets.ts and both touch the drafter registry (ai-draft-kinds.ts). True once both reuse the existing timeEntries catalog (amendment 9).
- "F5 parallel with F1-F4, F7": TRUE for code (line-stock files, activation). It must not ship its cost display before the readCost ruling (amendment 13).
- F2, F4, F6 all edit the same Add a total form, the addDerivedValue schema, render.ts and the rollup schema; the plan already serialises them, keep it that way.
- Two migration slices in flight (F4, F7) are parallel only in build mode with renumbering at merge; AGENTS.md section 5 puts migration and rung PRs on the train. Say so.
- Every slice sits on unmerged branches. AGENTS.md section 3: cut from main, never stacked. Nothing here starts until ROLLUPS-S1 and FAB-GAPS-2 are on main; F7 additionally needs X5-DOCGEN-2 on main.

======================================================================
3. WHAT IS MISSING, WRONG OR OVER-BUILT
======================================================================
Does a fab owner get phases, materials, hours and billing end to end?
- Phases: YES (Phase as a record, F3 steers there).
- Planned and actual hours, with totals beside the clock: YES after F1 + F4.
- Approved-only change orders: YES after F2.
- Planned material cost: YES (ROLLUPS-S1 + F1). Actual material cost: YES after F5 + F6, for people allowed to see cost.
- Billing: NO, not by this plan. By the audit's own rule (hand-typed JSON does not count) row 9 stays open until X5 slice 4 (Bill form + drafter). One invoice per project waits on X5 slice 3. Until then the owner gets one invoice per phase, typed as JSON. The note says this in section 7 but section 0 item 6 reads as if billing is delivered.
- Not in the plan at all: labour COST (hours x cost rate; TIME-CLOCK slice 5), so "job cost" is parts only; "billed to date / left to bill" on the Project (invoices are server-inserted, so a total over them stays refused under F1); change orders that feed billing (Contract = price + approved changes is display only; nothing bills an approved change order unless the owner adds a line).

Wrong:
- Section 10 "one-way doors: none in F1-F4". F4 puts a new source shape into the canonical rollup declaration (relationId is required today). That is a persisted language shape, the same class the note itself lists for F7/F8. Pre-tenant it is re-baselined, but it belongs in the list.
- Packet record: "a design read is owed before F4, F6, F7, F8" omits F5, which the same table marks Critical.
- Items 11, 12, 16 in section 1 above.

Over-built: nothing significant. F8 is the only piece that is not clearly needed (parts already bill at the kept price); it should be the last thing built, and only on an explicit owner yes.

Owner rules:
- Building blocks, not one-off screens: HELD. Every piece is an option on an existing block (Add a total, line stock) or one generic block (declareTimeLines) any business with a clock can use.
- AI proposes, a person saves: HELD for the drafters. The "Add clocked time" press is hard-coded humanRequired, which is right for money.
- AI maximally capable, prohibitions as owner settings with a Recommended preset: NOT ADDRESSED. The note never says what the in-app assistant may do with the new pieces at run time (read a cost total, prepare the Add clocked time press, propose Bill) or which owner setting governs it (amendment 21).
- Critical tier for money, bookings, permissions, signing, stock: HELD (F4-F8 Critical; F1-F3 correctly not).
- One migration per slice: HELD on paper (F4, F6, F7 one each); F8's "none" is wrong.
- Never weaken a gate: F1 narrows a fail-closed gate on purpose. Acceptable only with amendments 1-4.

======================================================================
4. AMENDMENTS A LANE MUST APPLY BEFORE BUILDING
======================================================================
Preconditions
 1. No slice starts until ROLLUPS-S1 and FAB-GAPS-2 are on main (all "Flips" lines, B12/B17c divide and the discovery test live only on those branches). Add FAB-GAPS-2 to the Depends-on column. Branch from main, never from a packet branch.

F1
 2. Key the insert table by (capability ID, operation variant), not capability ID alone: docgen create and bill share northstar.docgen:capability.generate. State how the variant is read from the operation's binding.
 3. Classify line fill explicitly instead of leaving it "unknown". It names its targetLineEntity; either it inserts through the generic create (which holds the parent lock and the maximum, so `none`) or it is `entities {targetLineEntity}`. Prove which with a test. Left unknown, one line-fill block puts every Customize type back under the refusal.
 4. Resolve the contradiction "unlisted -> unknown -> module-wide rule" versus "a unit test refuses an unclassified capability". Keep both, in this form: the code default is unknown (fail closed) AND the test fails the build until a row exists. Add control C-F1c: delete a first-party posting capability's row -> totals in its module still refuse (proves the default did not become `none`). List every registered capability on main in the table, including billing generate, custody, receiving, fulfilment, payables, receivables, settlement, ledger, inventory posting and open items.

F2
 5. Prove, with one test per capability that moves a record's stage (linked step, move approval, customer decide/sign, docgen hold states, line-stock slip states), that the move goes through the single state writer and takes the parent lock when a stage-filtered total is read by a validation. If any one does not, a stage total is refused inside a validation for that type (display only), in one sentence.
 6. State the retired-stage case: a total naming a stage that is later retired is refused at publish with a sentence, not silently counted as zero.
 7. `stages` and the CROSS-RECORD S2 catalog: F2 owns the catalog; record in the CROSS-RECORD design that S2 must reuse it, so two lanes do not both add it.

F4
 8. Remove "not void", "TIME-CLOCK Q12" and `approvedOnly` from the slice. On main an entry is open or closed. Write the rule as "closed head revisions only" and add one line: when slices 2 and 5 land they must extend this function (void excluded; approvedOnly option), owned by those slices.
 9. Reuse the existing `timeEntries: TimeEntriesOffer[]` catalog in targets.ts (entries with declared = true) instead of a new `timeBlocks` catalog; F7 does the same. This is what makes F4 and F7 parallel.
10. Specify the roll-up read. A Project total over N phases is N phases per get, not "one record per get". Give a set-based form (one call returning seconds per record for a set of record IDs, or a lateral join inside one statement), bounded by the outer total's maximumLines.
11. Specify roll-up rounding: the project sums SECONDS across phases and divides once, or it sums rounded phase hours. Pick one, state it, and add a control (three phases of 20 minutes at scale 1: 1.0 h versus 0.9 h).
12. Withholding: the new definer function must RETURN NULL when the viewer lacks the permission, not RAISE as time_entries_for_record does (0133:402), or the whole record page fails. Define how a withheld total is shown ("Hidden") and that a roll-up with any withheld inner total is withheld whole. Same rule for F6. Also state that the permission and entity arguments come from the compiled release, never from the request.

F5
13. Do not show cost in the take review or the slip panel to everyone. Either F5 mints `{type}_readCost` itself and gates the display on it, or F5 ships posting-with-cost with the money display withheld until F6. Add a control: a technician without readCost opens the take review and sees quantities only.

F6
14. Replace "whichever lands first mints readCost" with a named owner: F5 mints it (per amendment 13); F6 and BILLING-RULES slice 6 reuse it and must not mint. Q2 is answered before F5 starts, not before F6.

F7
15. Add F7's own row to F1's table. The press is a server writer that inserts Labour lines. Either it inserts through the provider's generic line create (holds the Phase lock and the line maximum, so totals over Labour lines work) or it declares an aggregate write as custody does. A fab owner will want "Labour billed" as a total; say whether that compiles. Add a control for the line maximum (press that would exceed it refuses whole, never writes a partial set).
16. Name the table the fed-once unique index sits on. The time tables are immutable (0133:98-108) and X5 9.2 forbids time_invoice_sources. If it is a new platform table (entry_id, entry revision, line record, live flag), say so; that is F7's one migration. State that the lines are written through the provider's record path, not by SQL in the definer function.
17. State how "a line table written ONLY by this block" is enforced: no generic create/update/archive operation is published for it (as line stock's minted slip has no create path), and the compiler refuses a declareTimeLines whose table has one.
18. Stated-bound rule. TIME-CLOCK section 9: an entry with a hand-stated start or end is never invoiced until someone else approves it. F7 must skip such entries until TIME-CLOCK slice 5 exists, or depend on slice 5. Add a control (a corrected entry is not picked up by the press). Add TIME-CLOCK slice 2 as the owner of the "correct refuses, naming the invoice" clause; on main there is nothing to correct.
19. Stale-line guard. Store the fed entry revisions on the feed row. If an entry changes after its line is written and before Bill, Bill must refuse that line by name ("Ben's hours on 12 March changed; press Add clocked time again"), not bill the old hours. Control: correct an entry, do not re-press, press Bill -> refused.
20. Add a reader rung for the new member and capability (the table says "1 / -"). State the rate's currency rule (the rate field's currency must equal the host's or the invoice's, refused in one sentence otherwise) and where hours x rate is rounded (once, on the line). Say what a missing rate does: the press refuses naming the worker; it never writes a zero-rate line.

F8
21. (All slices) Add one paragraph per block on the in-app assistant: it may draft every new member; at run time it reads totals with the viewer's permissions (a cost total is withheld from the assistant when it is withheld from the person); it may prepare "Add clocked time" and Bill but a person confirms. Express the limits as owner settings with a Recommended preset (recommended: assistant may prepare, person confirms; assistant never shown cost the person cannot see), not as hard-coded behaviour, except where the kernel already requires a person (stock and posting).
22. F8 is held. Before any build: (a) rewrite it to cite PARTS-FROM-STOCK door D4 ("price and cost never share a field", accepted by the owner) and put Q3 to the owner as a reversal of D4; (b) correct "no migration": it needs F6's definer read with readCost, or its own; (c) add the form and drafter entry; (d) state that the markup result is frozen on the line when the slip is taken and never recomputed. If the owner says no, drop F8; parts bill at the kept price.

Record fixes (docs, same commit as the amendments)
- Packet record: add F5 to "a design read is owed before"; add FAB-GAPS-2 and "on main" to dependencies.
- Section 0 item 6: say plainly that the owner cannot bill by form until X5 slice 4, and gets one invoice per project only after X5 slice 3.
- Section 10: list F4's rollup source shape as a persisted shape.
- Fix the three wrong or drifting citations (Q12; 0101:20-33; filtered-aggregates 160-261 and 42-46).

## Orchestrator ruling (2026-12-11)

BUILD WITH AMENDMENTS. Apply all 22 amendments to the design note first. Build order: F1, F2, F3 after amendments 1-7 (F3 in parallel; F1 then F2 serial); F4-F7 after amendments 8-22, serial as the read says. F8 (parts priced from cost) is HELD: it reverses PARTS door D4; recommendation to the owner is to keep D4 (parts billed at price, not cost) and drop F8 unless the owner asks for cost-plus billing. Slices are built onto the current integration train (ROLLUPS-S1 and FAB-GAPS-2 are in TRAIN-1/TRAIN-3, not yet on main) and ride a train; owner ruling 2026-12-11 favours speed.
