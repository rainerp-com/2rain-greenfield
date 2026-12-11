VERDICT: FIX

Review of packet P2P-1 at origin/packet/P2P-1 8b984c96d (code identical to ed8d928dc; the last commit only edits one
record line) against origin/packet/TRAIN-3 5ea65f0fd. Read: AGENTS.md §2, §4-§6, the record, design note §0, §2-§3.3, §4-§6, §8-§11 at
PROCURE-TO-PAY-DESIGN 83313c0d, the design read with its orchestrator ruling and owner addendum, the full diff.
Run by me in a git-archive copy with node directly (no pnpm, nothing in the shared directory): match-variance.test.ts 13/13,
document-match-customize.test.ts 7/7, all 11 manifest mutations applied by hand (each reds the tests it declares, with the
declared text, and nothing else), plus 38 mutations of my own to find untested branches. Not run by me: typecheck, eslint,
customization-upgrade 97/97, module-press-law, language coverage, check:app-release, test:unit 1563/1563, the 90 s sandbox
compile. Full CI has not run ("rides a train").

Kinds: [MONEY] wrong money can pass, or a claim is false in code; [PREVIEW] the engine disagrees with the issue path;
[GAP] test or control gap only. Nothing in this packet issues or posts, so 1 and 2 bite when P2P-3 mirrors this engine.
AGENTS §5 owes one discriminating red per silent-harm claim and tests elsewhere; 3, 4 and 6 are judged against that.

1. [MONEY] The match never sees the line amount that is issued, so I1's subtotal identity is not guaranteed.
   packages/canonical-model/src/match-variance.ts:58-79 (MatchLineInput has no amount), :326 (charged is recomputed from
   quantity x unit price x discount); packages/canonical-model/src/document-match.ts:194-206 (the binder only requires the
   role's amount field to be a different field); packages/canonical-model/src/open-item.ts:769-775 (a line amount is any
   stored exact decimal at the item's scale); packages/postgres-provider/src/open-item-capability-executor.ts:226, :978-984
   (issue totals the stored line amount); test/fixtures/document-match.ts:162 (the fixture's Amount is an entered field).
   Design §3.2's declaration lists `amountField` on the target; this declaration dropped it, and the schema comment
   (document-match-schema.ts:8) says the line amount is "read from the issuing role", but nothing reads it.
   Example: Mill bill line, quantity 10, unit price 10.00, order price 10.00, Amount typed as 5,000.00. The engine says
   charged 100.00, expected 100.00, variance 0.00, within, at zero tolerance. The issue path totals 5,000.00. I1 ("sum of
   variances = bill goods subtotal - sum of expected") gives 0.00 against 4,900.00. Claim 1's rounding rule itself is
   true (it equals commercial-amounts.ts lineAmounts); what is missing is any tie between that number and the stored one.
   Fix, in this packet because P2P-3 copies this input into SQL: (a) add the stored line amount in minor units to
   MatchLineInput and refuse by name (for example MATCH_AMOUNT_MISMATCH) when it differs from the recomputed charged
   amount; or (b) make the binder refuse a rule unless the role's line amount is a derived value of exactly these
   quantity, unit price and discount fields with the same single half-up rounding. Add the example as a test with an
   expected-red control, and assert the subtotal identity in the property test.

2. [PREVIEW] The cap check is per line, so the engine passes two lines that together exceed one delivery line.
   packages/canonical-model/src/match-variance.ts:285-304; MatchLineInput carries no source line identity.
   Example (I4): delivered 100, returned 20, 80 left. Line a 50 and line b 50 both name that delivery line, each with
   remainingQuantity 80. I ran it: ok, within, charged 1,000.00 for 100 units. X31's SQL sums per source line under its
   lock (db/migrations/0114_progress_allocations.sql:122-141) and would refuse PROGRESS_QUANTITY_EXCEEDED, so no wrong
   bill issues; but the preview and the AI draft would say "within" for a document issue refuses, claim 4 ("quantity
   over the remaining cap refuses") holds for one line only, and design §8 makes this engine the oracle the SQL
   evaluation rows must equal.
   Fix: carry the order line and delivery line identity on each input line and compare the sum per source with the
   remaining quantity; or state in the input contract that the caller passes remaining net of sibling lines. Test it.

3. [GAP] The digest (claim 5) has one control, and seven of its fields can be deleted with every test green.
   packages/canonical-model/src/match-variance.ts:422-441; test/unit/match-variance.test.ts:373-409.
   Deleting currency (line 428) or matchId (line 426) survives: no test varies either. Example: an approval of a CAD 42.00
   difference stays valid for the same numbers in USD if someone later drops the currency line. Deleting line discount,
   expected discount, expected unit, line variance or total variance also survives, because every test edit moves two
   digest fields at once (the "source price edit" case changes expected unit and variance together).
   Fix: one assertion per digest field that changes only that field (a tiny quantity hides a discount or price change
   from the rounded variance), a currency case, a rule ID case, and one control per independent field.

4. [GAP] Claim 8 (I10) is tested on the order side only; "required" and three other wall checks are untested.
   packages/canonical-model/src/document-match.ts:141 (required), :144 (source side company-owned), :150 (currency required),
   :290-306 (delivery parent); test/unit/document-match-customize.test.ts:165-182.
   Replacing `r.required &&` with true, or `companyOwned(source) &&` with true, leaves 7/7 green. No test makes the
   delivery header tenant-shared or the order link optional. The one I10 control mutates the target side and is killed
   only by the order-line case.
   Fix: add cases for an optional order link, a tenant-shared delivery header and a tenant-shared line type, with a
   control for `required` and one for the delivery parent.

5. [GAP] Claim 7 says the binder "refuses by name (16 cases tested)"; nine of its refusals are not tested.
   packages/canonical-model/src/document-match.ts:114 (computed field as a price), :117 (precision), :150 (currency not
   required), :336 (class not among the options), :342 (two-way classes without a delivery), :357-358 (decider is not a
   transition permission, or is on another type), the order-parent self check at :220 and "the delivery and the order
   are two different lines" at :285. Each can be removed with 7/7 green. The test table has 16 rows but several rows
   share one message, and the row at document-match-customize.test.ts:113 accepts either of two messages.
   Example: a rollup or derived total named as the unit price binds if line 114 is dropped, and the engine would then
   match a number nobody entered.
   Fix: one row per refusal with its own message, and the fixture needs an enum class field and a derived decimal.

6. [GAP] Claim 3 "exactly at the limit is within" is proven for the percentage only.
   packages/canonical-model/src/match-variance.ts:391; test/unit/match-variance.test.ts:210-224.
   Changing `>` to `>=` on the document total stays green (total 6.00 against a limit of 6.00 is never tried; the code is
   right, I ran it). Claim 4's MATCH_INPUT_INVALID for a line ID named twice (:219) and a negative absolute limit (:231)
   are also unguarded. The property run sets only pricePercent (:481), so absolute limits, the document limit and
   holdFavourable never meet the oracle. receiptCap has a table but no separate reference or property run, which design
   §8 asks for.
   Four controls (p2p1-delivery-currency, p2p1-quantity-over-cap, p2p1-order-company-wall, p2p1-delivery-same-quantity)
   declare a helper's generic text ("the engine evaluated a document it must refuse", "the binder accepted a rule it
   must refuse") as the expected red. My unrelated mutants (unit check removed, delivery requirement removed) red the same
   test with the same text, so that text does not identify the refusal; the specific messages written at
   match-variance.test.ts:338 and :358 can never print because refused() fails first.
   Fix: add the three cases; let the property run draw absolute limits and holdFavourable; add a receiptCap oracle; pass
   the specific message into refused()/refusedWith() and declare that in the four controls.

7. [MONEY, small: a claim false in code, no amount wrong] A non-integer rule version or tolerance revision throws instead of refusing.
   packages/canonical-model/src/match-variance.ts:213-236 validate neither; :427 and :429 feed them to canonicalize.
   Example (run): tolerance.revision 1.5, tolerance.revision NaN and version 1.5 each throw
   CANON_NUMBER_NOT_SAFE_INTEGER out of matchVariance; revision -1 is evaluated. Claim 4's "malformed input
   MATCH_INPUT_INVALID" is false for these inputs and a preview would crash rather than say why.
   Fix: refuse MATCH_INPUT_INVALID unless both are positive safe integers; test it.

8. [MONEY, decide] With "hold favourable" off, an undercharged line cancels an overcharged line on the document total.
   packages/canonical-model/src/match-variance.ts:387-393.
   Example I ran: line a 10 x 13.00 against 10.00 (+30.00), line b 10 x 7.50 against 10.00 (-25.00), document limit
   10.00, no line limits, holdFavourable false: total +5.00, within. The code matches the record's wording ("a total
   charged below expectation never holds") but 30.00 of overcharge passes a 10.00 limit. Neither the design nor the read
   (with its ruling and addendum) says whether the total nets. Fix: record the choice in Decisions, or sum only the unfavourable lines when the setting
   is off. One line of ruling from the orchestrator settles it.

9. [Wording] The engine header says a unit that differs from the delivery's refuses; the engine cannot see that unit.
   packages/canonical-model/src/match-variance.ts:38-40 against :279 (order unit only; the delivery input has no unit).
   The delivery side is X31's link unit field, so behaviour is covered there, but the comment and claim 4 read as if
   this engine checked it, and a delivery unit cost per box would be applied to a quantity in each. Fix the comment, or
   add the delivery unit to the input and compare it.

10. [Record] Three statements in the record need narrowing.
   - Claim 10 "proven on two families": the binder is; the compiler and the Customize member are proven only for an
     order-only rule (test/unit/document-match-customize.test.ts:48-63, 184, 217). A rule with a delivery, classes and
     the delivery-cost basis has never compiled. The record's Filed section says why; the claim should say it too.
   - Claim 9 "over listed targets only (rule 10)": the list is prompt text (packages/customization/src/ai-draft.ts:304).
     An unlisted ID is stopped by the compile-time binder, not by the drafter. Same as declareDocumentTax; say so.
   - packages/customization/src/apply/document-match.ts:74 derives a tolerance setting ID that nothing checks exists.
     P2P-0 is not built (its branch carries no code yet). File the seam: P2P-3 must refuse a rule whose setting is absent.

Scope: nothing outside the packet. No migration, no reader rung, no posting, no first-party name in the new files; the
allocator and run arithmetic are not built (amendment 7). The compiler call sits after bindProgress (compiler.ts:779,
794). Money arithmetic in the engine is BigInt throughout with one half-up rounding per amount, and matches
commercial-amounts.ts lineAmounts at scale 2.

For the owner
The price check compares unit prices to the cent correctly, but it never looks at the line total that is actually billed, so a bill with the right unit price and a wrong typed total would pass once the next packet turns this check on; that needs fixing first.
The rest is smaller: the on-screen check can say "fine" for two lines that together bill more than was delivered (the database would still refuse it), and several safety checks have no test that would notice if they were removed.

## Orchestrator ruling (2026-12-11)
FIX: all ten findings adopted. (1) Blocking money defect: the match reads the stored line amount the document totals, never a recomputed price x quantity. (2) The cap check sums every line against the same delivery line. (8) Ruling: favourable differences never offset unfavourable ones in the document-total limit; the limit is checked against the sum of unfavourable differences, whatever the hold-favourable setting. (7) Typed MATCH_INPUT_INVALID. (3)-(6) the missing tests and controls, each control declaring a message only its own mutant produces. (9)-(10) wording and record. Reviewer: Fable 5.2 (Mythos unavailable until Dec 15).
