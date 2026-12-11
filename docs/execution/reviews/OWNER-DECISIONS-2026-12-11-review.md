VERDICT: FIX

Line numbers are from the packet tree at `8d736631e`. The date and both owner quotes are present and match the five addenda, and the role names are correctly left unratified. The problems are over-recording, missed rulings and contradictions with unamended text.

**Records more than the owner approved**

1. `docs/decisions/ADR-0080-connector-framework.md:330-332` (also `:102`, `docs/execution/rulings/2026-12-11-owner-decisions.md:17`, `docs/execution/packets/OWNER-DECISIONS-2026-12-11.md:19,36-37`): D1 "where secrets live" sits under the owner quote. The INTEGRATIONS addendum says "Approved: D2 and D3" only; D1 was never put to the owner. Fix: move D1 out from under the quote and attribute it to the orchestrator's GO ruling, or get a separate owner yes.
2. `docs/execution/rulings/2026-12-11-owner-decisions.md:25-26`: "Companies with a second approver keep self-approval off unless the owner setting turns it on" goes beyond the addendum, which covers only a one-person company. Fix: delete the "unless…" clause or attribute it to the read's amendment.
3. `docs/decisions/ADR-0093-ledger-and-posting-rules.md:438,460`: "a rounding role" is listed among the unratified new names, but the design uses the existing ratified `rounding_difference` (`:101`). Fix: name `rounding_difference` and drop "rounding" from the unratified list. The ruling file's list (`:30-31`) omits it, so the two lists also disagree.
4. `ADR-0093:445-450` and `ADR-0067:83-86`: the D7/D8 detail (proportional relief, no overhead, labour rate) and the D3 lot/serial rule are recorded as approved. The read marks all three "accountant needed". Fix: add "accountant questions D3, D5 stock-on-hand split, D7, D8 stay open" to the ADR-0093 amendment, as ADR-0067's already does.

**Overturned rulings missed**

5. `docs/design-notes/X22-INVENTORY-POST-BIND.md:167` (A12, "Keep the exact match tolerance") and `:173` (Q3, "exact base plus frozen non-recoverable tax") are X22's actual rulings and are untouched. The packet annotated only the proposal prose at `:24` and `:72`. Fix: mark both overturned by INV D5, 2026-12-11.
6. `X22:166` (A11) and `:172` (Q2) still hold every unknown-cost fact. Fix: mark them amended for gains only (INV D4).
7. `X22:149-150` rules a build is a neutral convert that "never books a P&L leg". The WIP/labour amendment (`ADR-0093:445-451`) books labour applied and production variance, and the INV read (line 13, amendment 26) names this conflict. Fix: add the superseding line to X22 and to the amendment: the WIP route applies to records with labour or partial completion.
8. `ADR-0093:424`: the 2026-11-29 §3 sentence "A difference requires separate confirmed resolution" has no inline marker, unlike `:19` and `:320`. Fix: add "Overturned 2026-12-11, see below".

**Contradicts text left unamended**

9. `ADR-0093:443-444` claims door 1's money form is unchanged. The design's home-only lines (rounding, exchange, revaluation) carry amount 0, against `:123`, `:128`, `:135` and `:317` ("positive amounts"). The kind list at `:119` has no `exchange` or revaluation kind. Fix: amend those lines for home-only lines and the new kinds, or drop the "unchanged" claim.
10. `ADR-0093:434-444` omits the half-even rule (`home = round_half_even(amount × rate)`). The GL-CLOSE-FX read (`:148-149`) says D1's ADR text must state it. `:131-133` ("never rounded", "the one computed split is recognition") is now untrue. Fix: state the rule and amend `:131-133`.
11. `ADR-0067:24` still forbids "monetary stock-count evidence", while `:92-93` admits a person-entered cost on a count gain. Fix: amend `:24`, or say where the entered cost is stored.
12. `ADR-0067:32` ("no FX or cross-currency total is permitted") is left silent now that ADR-0093 admits conversion. Fix: one sentence saying whether it stands (pools stay per cost currency).
13. `ADR-0080:19` was rewritten, not annotated: the original "contract and mapping versions" is gone, which un-pins all mapping versions. `:156` and `:162` still record and dispatch a "pinned mapping", and `:329` says release-declared mappings stay compiler-checked. Fix: restore the original sentence and append "(per-tenant mappings: amended 2026-12-11)".

**Wrong citations**

14. `ADR-0093:427,435`, ruling file `:13`, packet record `:13`: "§11's Currency row" does not exist. The row is in §9 (`:307-320`). Fix: change §11 to §9 in all four places.
15. `ADR-0093:440`: "pure allocation emits no journal entry" is quoted as ADR-0093 text, but it appears only in `docs/design-notes/LEDGER-REPORTS-1.md:121`. Fix: cite that note and annotate it, or cite the 2026-11-28 apply amendment (`:413-419`).
16. `ADR-0080:330`: "amends line 101" is now `:102` after the packet's own insert. Fix: cite by quoted text only.

**Minor**

17. Plan `:273-274`, `:2167-2170`, `:3296-3299`, the two X22 annotations and `docs/execution/loop-ux-plan.md:25` carry the date but no quote. Fix: add the quote or a link to the ruling file.
18. `docs/design-notes/X26-PURCHASING-COMPLETE.md:34-35` splits the variance between stock and the variance account, and `docs/design-notes/X31-PROGRESS-QTY.md:60` reopens a returned quantity unconditionally. Both now conflict with the rulings. Fix: one "superseded 2026-12-11" line in each.

The supplier-returns freeze, plan §10.4 rung 8 and §12.3, and the MULTI-ENTITY addendum (D1 only) are handled correctly. I did not read the five design notes in full, only the cited sections.

**For the owner**

Your two yeses are written down with the right dates and words, and the account-role names are correctly left for you to approve separately. The packet needs one more pass before merge: it records a few things you were not asked (where connection passwords are stored, self-approval in larger companies) and leaves several older rules standing that your decisions overturned.

## Orchestrator ruling (2026-12-11)
FIX: all findings adopted. Record exactly what the owner approved, no more (items 1-4); mark every overturned X22/ADR line inline (5-8); amend every contradicted line (9-13; ADR-0080:19 is annotated, never rewritten, and mapping versions stay pinned per the D2/D3 wording); fix citations (14-15). Accountant-open items stay open.
