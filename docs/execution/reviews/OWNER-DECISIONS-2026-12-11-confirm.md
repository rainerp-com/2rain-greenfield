FIX
Confirm read of origin/packet/OWNER-DECISIONS-2026-12-11 at 2a8e871e9 (fix round), against review d410f5742 and the
owner-decision addenda, design reads and design notes on the five packet/<X>-DESIGN branches plus
SCHEDULER-SHARED-DESIGN. Read with git show/diff only; nothing checked out, committed or pushed.

Result: 17 of the 18 review findings are fixed as asked; finding 9 is half-done (issue 2). No owner approval is
over-recorded at decision level. ADR-0080 line 19 is restored verbatim and annotated, not rewritten. Two issues sit on
the one-way money door (1, 3); 2 and 4-5 are one-line annotations.

1. ADR-0093 2026-12-11 amendment contradicts itself on which lines may carry amount 0 (money door).
   The Conversion bullet says realised gain or loss posts "as a line of the settling entry, or as one `exchange`
   entry" (GL-CLOSE-FX read amendment 18). The next bullet, rewritten in the fix round, limits home-only lines to "the
   one rounding line, and the gain or loss lines of `exchange` and `revaluation` entries ... no other line may carry
   0" (design invariant I5). A gain or loss line inside a settling entry of an ordinary kind is then forbidden. The
   contradiction is inherited: the read's amendment 18 never widened I5, and the read is otherwise silent. This needs
   an orchestrator ruling (widen the home-only list to the realised line of a settling entry, or always use a separate
   `exchange` entry), then one sentence in the ADR. The read says this cent rule belongs in the text the owner signs.

2. Finding 9 half-done: ADR-0093 §4 Money bullet (line 128, "Side plus a positive `bigint`", owner door 1) has no
   zero-amount note. It received only the half-even note. The record's fix line 9 claims the money bullet was
   annotated for home-only zero-amount lines; the Line bullet, storage invariants and §9 row were, this one was not.
   Fix: add "(amended 2026-12-11, D1: a home-only line carries 0)" after "positive `bigint`".

3. ADR-0093 says "conversion and revaluation never touch inventory or work in progress"; the source says less.
   INV-VALUATION read amendment 37 is "until GL FX-1 lands, pools stay per cost currency; FX revaluation never touches
   inventory or WIP". The ADR adds "conversion" and drops "until FX-1 lands". The same bullet gives every journal line
   a home amount, which includes inventory-asset and WIP lines, and ADR-0067's own note says conversion "applies to
   journal lines only". Fix: say "cost pools stay per cost currency and revaluation never touches inventory or work in
   progress; journal lines on those accounts carry a home amount like any other", and keep or rule on the "until FX-1"
   qualifier.

4. ADR-0093 "Accountant questions stay open" lists only the INV-VALUATION items, not the GL-CLOSE-FX ones.
   The amendment records revaluation and realised gain or loss, whose open accountant questions are in the
   GL-CLOSE-FX read: D2 (rate for GST/HST on foreign invoices), D4 (which balances are revalued), D6
   (revalue-and-reverse, tax on unrealised gains), D7 (year end), D3 (P&L placement). The ruling file covers them only
   as "the other accountant items in the five reads". Fix: name them in the ADR bullet.

5. ADR-0067 "Partial and unknown coverage hold the whole posting with its reason" has no inline marker.
   The 2026-12-11 amendment says it is overturned for gains, but the sentence itself is unmarked, unlike every other
   overturned line. Fix: add "(amended 2026-12-11 for gains only, INV D4, see below)".

Checked and correct (no change needed):
- Three owner replies. (a) 03:03Z: FX conversion, stored FIFO layers, WIP and labour, D4, D5 recorded; the permanent
  role names are left unratified in ADR-0093, ADR-0067 and the ruling file, the lists agree, and
  `rounding_difference` is named as the existing role. (b) 03:06Z: returns freeze lifted in current-plan.md and
  loop-ux-plan.md; self-approval limited to a one-person company, audited, second-approver companies unchanged;
  return-reopen is an option; integrations D2/D3 only. (c) 03:26Z, scheduled jobs as a robot account (SCHED D2/D3): not
  recorded anywhere on this branch, and the record says "two replies". That is correct for this packet, because the
  SCHEDULER-SHARED addendum says SCHED-3a carries the identity ADR text itself; make sure that lane does.
- The INTEGRATIONS addendum cites ADR-0080 ":101" among the lines overruled; :101 is "Outside the demo no vault is
  bound", which is D1 (secrets). The packet attributes it to the orchestrator, not the owner. Conservative, and it
  matches the review ruling.
- Detail sentences traced to source: entered-cost source `entered` and `inventory.cost.enter` (INV-VALUATION D4,
  migration table); part-consumed layer reversal refuses (read amendment 21); variance threshold (read amendment 34);
  neutral convert kept for no-labour single completion (read amendment 26); half-even, residue bound, cumulative
  partial settlement (GL-CLOSE-FX design and read amendment 18); mapping revision pinned per run (INTEGRATIONS 3.3);
  "return for replacement / for credit" (PROCURE-TO-PAY read).
- X22 table row, bill-match text, convert addendum, A11, A12, Q2, Q3 annotated with the originals kept; X26 and X31
  superseded lines; LEDGER-REPORTS-1 X37 row; ADR-0080 :48 annotated; plan 2.3, 10.4 rung 8, 12.3 annotated with quote
  and ruling link; §11 corrected to §9; no whitespace errors; the packet's own commits touch docs/ only. No ADR or plan
  line elsewhere forbids self-approval of bill variances or labour in the books.

## Orchestrator ruling (2026-12-11)
FIX (docs only). (1) One rule, one sentence: every posted line carries a nonzero home amount; a zero transaction-currency amount is allowed only on exchange lines (realised or unrealised gain/loss, wherever they appear, including as a line of the settling entry), revaluation lines and rounding lines. (2) Annotate the ADR-0093 section 4 Money bullet with that rule. (3) Use the source wording exactly (INV read amendment 37): revaluation never touches inventory or work in progress, until FX-1 lands; drop "conversion". (4) List the open GL-CLOSE-FX accountant items (D2 tax rate, D3, D4, D6, D7) beside the INV-VALUATION ones. (5) Add the inline 2026-12-11 marker to ADR-0067 "Partial and unknown coverage hold the whole posting" (overturned for gains). Annotate, never rewrite.
