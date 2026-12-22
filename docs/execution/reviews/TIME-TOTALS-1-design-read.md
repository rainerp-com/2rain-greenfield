GO

GO with amendments: hours-only now and labour cost left to TIME-COST-1 agrees with MFG read am. 15, FAB-GAPS-3 §0/§5, TIME-CLOCK §9 and INV-VALUATION P10/P11. The block is the generic `addDerivedValue` total over `addTimeEntries`, with no one-off screen. Nothing was run. I did not open X5-DOCGEN.md, G16-LINKED-READS or the FAB-GAPS-3-S1 review; the docgen check rests on the addendum excluding billing time and on FAB-GAPS-3 §7.

**Amendments**

1. **Bind all of FAB-GAPS-3 §5, not the four restated invariants.** The restatement drops these, and each must be named in the addendum:
   - the set-based read, one call per statement, bounded by the outer total's `maximumLines` (A10);
   - the function returns no rows when the permission is missing and never raises (`time_entries_for_record` raises at `0133:402`), with `permission` and `entity` taken from the compiled release and EXECUTE granted to `north_star_runtime` only (A12);
   - a roll-up with any withheld inner total is withheld whole (A12);
   - the two compiler refusals (no time block on the type; a time total inside a validation);
   - the new persisted `source` shape (a door, re-baselined pre-tenant), the query reader rung and the Critical migration.

2. **Add control C-F4e for the partial sum.** A roll-up over two children, one withheld from the reader, must show "Hidden"; a partial number is red. Without it a withheld child silently under-reports hours.

3. **Rewrite I1 by fact, not by state name.** `0133` allows only `open` and `closed`; TIME-COST-1 adds `approved` and runs in a parallel wave. A literal `state = 'closed'` filter would silently drop approved hours when P10 lands. Say "head revision that has ended and is not void", and record that P10 owes the control "an approved entry still counts in the hours total".

4. **Make I3 exact on permissions and the company wall.** F4's function takes one permission, so "checks both" is not yet true. State where the record's read grant is enforced, and that a roll-up checks each child in that child's own company. A child in another company or with a NULL company withholds the roll-up; it is never summed and never silently skipped. Extend C-F4a to the roll-up case.

5. **State the screen form and the closure honestly.** This base has no "Add a total" form (FAB-GAPS-3-S1 record, Decisions), and MFG am. 13 says a JSON-only row is not closed. Either the form option "Time clocked on this {Type}" is in scope, or D04 / row 6 is recorded as "drafter and JSON only; closes with CUSTOMIZE-FORMS-2". The drafter entry reusing the existing `timeEntries` catalog (A9) is in scope either way and must be named.

6. **Demote Decision 3, I4 and the "Cost (later)" permission paragraph to one filed line.** They design another packet's block:
   - "TIME-COST-1 or a follow-on" names no owner, the pattern FAB read am. 14 rejected;
   - INV-VALUATION B8 already lists cost reads for Rollups under `inventory.cost.read`, so a `timeCost` source risks a second owner of the same read;
   - file for TIME-COST-1's read: an hours total beside a cost total on a one-worker record reveals the pay rate.

7. **Narrow the rounding sentence in I4.** "Never round the same quantity" is too strong: TIME-CLOCK §9 rounds invoiced hours half-even, and the §6.3 Time-list footer total has no stated rounding. Keep only "this total rounds hours once, half away from zero, from summed seconds". File for TIME-CLOCK slice 2 that the footer must reuse this function so the two figures cannot differ.

8. **Fix the base and order paragraph.**
   - No train contains FAB-GAPS-3-S1 `56c3781fd`; only that branch and this one do.
   - The base carries two `0138` migrations, which stops any install, so the PostgreSQL controls cannot run until integration renumbers them.
   - "TRAIN-3 or later" is stale: TRAIN-4 exists and the MFG ruling names TRAIN-5.
   - The lane does not resolve `.github/workflows/ci.yml` alone; AGENTS §5 requires a Critical read first.
   - Rule: the build starts only from a train tip that already holds S1 with migrations renumbered, or the orchestrator makes that merge.

9. **Name the collision with G16 slice 2.** The MFG read serialises F1 → F2 → F4 and G16 slice 2 on the derived-value apply and `filtered-aggregates.ts`, and `origin/packet/G16-LINKED-READS-S2` exists. Record the order (F4 first, or after it) as an orchestrator ruling; otherwise it is STOP (b).

10. **Complete the test list.**
    - `mfg-discovery.test.ts` and MFG-GAPS.md are not on this base, so the D04 flip is only possible after the train merge; say so.
    - Add the FAB flips F4 owns: B17, B17b (project roll-up) and B17c (% of plan).
    - Add the two compiler-refusal tests.
    - Add MFG am. 12: publish the chain once through the isolated worker and record the seconds against the 90 s limit and the added unit-suite seconds.

11. **Scope and size.** With amendments 1-5 and the form excluded, F4 is about one lane-day (Critical migration, one rung, five controls). The train merge and the "Add a total" form are not inside that day. Split only at that boundary, by the orchestrator.

12. **Record fixes.** Cite the owner approval at its real path, `docs/execution/reviews/INV-VALUATION-DESIGN-design-read.md` (owner decision addendum, on `origin/packet/INV-VALUATION-DESIGN`); it is not on this branch. Keep the charter correction for MFG block 10 as written.

**For the owner**

- The decision is right: build the "total clocked hours" option now as a general Customize total that any record with a clock can use, and keep labour cost in money with the pay-rate and approval work.
- Before building, the lane must close two gaps: a total that hides one job's hours from a viewer must show "Hidden" rather than a smaller number, and the option has no screen form on this base, so it is assistant-only until the totals form lands.

## Orchestrator ruling (2026-12-11)
GO, all amendments adopted: hours only; cost stays with INV-VALUATION P10 TIME-COST-1. Amendment 5: the form option "Time clocked on this {Type}" is in scope so the row closes. Build lane relaunched from this branch tip.
