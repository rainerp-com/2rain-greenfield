Checks finished; verdict follows.

GO

With the amendments below. The decision stands: header hop only, stored and re-derived rather than a snapshot, on the existing `addDerivedValue` with no new member or screen. The gaps are in the invariants, controls and order. I read everything by `git show` and ran nothing. Amendment 3 is unverified beyond finding the call sites, and I did not open the s1 G16 design read or the INV-VALUATION and X5-DOCGEN notes.

1. **Header lock only exists on totalled relations.** `lockTotalledParents` (`module-runtime-interpreter.ts:4170-4262`) returns early unless the line's contract carries `totalledRelations`. A line table with no total takes no header lock and has no maximum, so a line created during a header edit keeps the old value for good. Either slice 2 adds the parent relation to `totalledRelations` itself, or it refuses a header read on an untotalled relation at compile and apply. Add a red control: skip the lock, and a concurrent line create stores the old quantity.

2. **Lock order contradicts ADR-0094 obligation 9.** The pinned order is existing line row, then header, "so no writer holds the header and waits on an existing line" (`:4160-4169`). The re-derive holds the header and then writes lines. The note must state the new order and what a deadlock with a concurrent line edit becomes (a named, retryable refusal), with a PostgreSQL test. This is an ADR conflict, so it is written down before build, not improvised.

3. **Name every header writer and line inserter.** `deriveStoredDecimals` has four call sites (`:1590`, `:2098`, `:2249`, `:4446`). The build first proves which of generic update, transition with a patch, line fill, docgen create, record templates and line stock reach it. Any header writer that skips the re-derive, or line inserter that skips the header read, is refused at compile for a type using this operand. Reuse FAB F1's capability-insert table, not a second list.

4. **Restrict the header operand.** It must be a stored field of the header that is not a total, not a derived total, not core-written (`coreWritten`, `line-totals.ts:2054`), and public or internal. The same staleness refusal X12 applies on the row applies across the hop.

5. **Control C3 cannot go red; replace it.** X12 already refuses a stored value reading a total (`line-totals.ts:2045`), so the cycle line, header field, total, line is unreachable, and `evaluationOrder` is per record type anyway. Keep it as a plain test. The replacement control: the line reads a header derived value H2 = f(H1); editing H1 must leave the line with the new H2 (re-derive before the header's own derivations gives the old value, red).

6. **Parent relation means `parentScopedChild` only.** Totalled relations also admit `reference` links (`:4189-4190`), which are separate records with their own grant and possibly company. Refuse those here. Also prove at compile that the line's read permission is the header's; the "one record grant" claim is asserted, not shown. If it does not hold, the stored copy launders the header field.

7. **Company wall on create.** "No isolation hop" is too strong: on a line create the header id is caller input. Read the header in the writer's company before the lock, as G16 N1 does (`:4222-4239`). Add a red control: drop the company predicate, and company B's header value lands on company A's line.

8. **Line bound is wrong.** "(100)" is not the maximum: `DEFAULT_MAXIMUM_LINES` is 1,000 and a templated relation needs at least 200. The bound is the relation's declared maximum; run the test at it and state the worst-case time inside the lock.

9. **Empty versus missing header.** An empty header field leaves the value absent, as same-row operands do ("absent while an operand is absent"). Only a header that cannot be found refuses. The answer to Q2 ("a stored read never blanks") blurs these and would refuse every line write under a blank header quantity.

10. **Audit and line rules on re-derive.** Each re-derived line gets its audit row and row-version bump, and line rules watching the derived field re-run. Otherwise a rule such as "quantity required <= X" is bypassed silently. Tighten I1 to match the code: values recompute when an operand changes (`:4101`), not on every write, and existing lines stay absent after the value is added until first touched.

11. **Cost refusal has nothing to bind to.** No `readCost` or `inventory.cost.read` exists on this base. Drop the refusal sentence from slice 2 and hand it to the packet that mints the cost permission (FAB F5 or INV D11), as that packet's control. Slice 2 keeps I6 and restricted fields unresolvable. State that hours times a header rate is a display estimate; labour cost stays TIME-COST-1 (INV P10), and nothing here overlaps X5-DOCGEN beyond amendment 3.

12. **One owner for C05.** MFG-GAPS lists C05 under blocks 1 and 2, and BOM-1's `scaled` fill writes the same figure as a snapshot. Slice 2 owns the live "quantity required"; BOM-1 fills "quantity per" unscaled into it. BOM-PLANNING line 155 already refuses a derived fill target, so say this in both notes and re-point the walk.

13. **Order and base.** Drop "merges that branch (two-parent)": AGENTS §3 forbids stacking, so start when F1/F2 is on the train. Correct the record, which says F2 is unbuilt while the addendum and TIME-TOTALS-1 say it is on `packet/FAB-GAPS-3-S1`. No APPLY-PARITY-1 branch exists, so slice 2 carries its own compile-equals-apply check for this operand instead of depending on it.

14. **State the rung.** The header's update contract gains a compiled key, so an operation reader rung is owed (the `DERIVED_CHAIN_OPERATION_READER` pattern). Say so, and say no migration and no Critical path.

15. **Size.** As written this is two days or more: binder, the interpreter, apply, form and drafter, concurrency tests and controls. It fits about a day only if narrowed to a totalled `parentScopedChild` relation, with header writes through generic update and transition-with-patch, and every other writer refused at compile.

**For the owner**
- The idea is right and reusable: any line on any record can use a figure from its own header, and it updates itself when the header changes, so a work order's quantity required never goes stale.
- It is not ready to build as written: eight safety details need pinning first (the main ones are two people editing at once and keeping companies apart), and it is a day's work only if kept to the narrow version.

## Orchestrator ruling (2026-12-11)
GO with every amendment; build the narrow version only (one link, child reads its own header). The eight safety details (concurrent edits, company wall and the rest) are build requirements, each with a test and an expected-red control. Build lane relaunched from this branch tip.
