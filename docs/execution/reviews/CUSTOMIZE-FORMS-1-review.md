VERDICT: MERGE (no blocking production defect; test gap 1 sits on the money path and should be closed in this packet or the next one)

Reviewed: origin/packet/CUSTOMIZE-FORMS-1 at b8c893ba4 against merge-base 506750fd6 (origin/main). LIGHT, one review.
How: read-only, by reading. Nothing was run (no pnpm) and full CI was still running. `git diff` was not available to me here, so
the change list comes from a whole-tree comparison of `git archive` of both commits: 16 paths, exactly the record's changedPaths
plus docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md and the record itself. package.json only adds customize-forms.test.ts to
test:unit.

WHAT I CHECKED AND FOUND SOUND
- Member shape. All three draft functions build the member from the catalog row in the member's own key order and hand it to the
  same service.draft / parse / apply path as hand-typed JSON. Apply and the compiler stay the authority; the catalog only narrows.
  I found no form or drafter path that can author something the hand-typed path refuses.
- bindRatePlan billing roles (money). Form field -> draft key -> apply binding is one-to-one with no crossing:
  customer->customerFieldId, currency->currencyFieldId, start->startFieldId, end->endFieldId, quantity->quantityFieldId, zone->zone
  (customize-screen.ts:3175-3182, billing-binding-draft.ts:361-368, apply/billing-binding.ts:481-490). Catalog filters match
  rolesProblem (required link / required text; text max 3 required; date-time; required number). Posting roles offered are the
  invoice's allowedRoleIds only when it has a line role field, the same set draftLinesProblem checks (open-item.ts:1483-1484).
- ids. BindRatePlanDraft omits ids and LineStockDraft is strict, so neither the form nor the drafter can supply them.
- Validation is server-side. The only browser-only attribute is `required` on the zone input; the draft function re-checks it.
- DRAFTER_EXCEPTIONS. The three removed lines are replaced by real DRAFTER_KINDS entries with conversion in ai-draft.ts; no gap is
  hidden there. The new EVAL_CASE_EXCEPTIONS are disclosed under Owed.
- Drafter change sets. A plan or role added earlier in the same change set is listed for a later member: production passes
  `definition` to draftPatchFromRequest (postgres-provider customization-service.ts:1526), which enables targetsAfter.
- Linked step. The catalog's move filter matches compiledLinkedSteps' first rules (one step, no approval, one active
  person-confirmed move op; canonical-model linked-step.ts:226-252) and it reads linkableBooking for the operation. I did not
  compare the rest of compiledLinkedSteps or the storage rules line by line; for those the evidence is the fixture test that
  applies every listed combination and asserts problem === null. Lifecycle action slugs are unique, so the label lookup cannot
  land on a different move than apply's.
- Line stock. Catalog mirrors L1-L5, L15, L8 and trial-applies the first choice on a shallow copy (apply works on a clone, the
  source is not mutated).

PRODUCTION DEFECTS (blocking)
None.

PRODUCTION OBSERVATIONS (not blocking; the first is on the money path)
P1. Start / End are pre-selected by field order, not meaning (customize-screen.ts:3152-3158: dateTimes[0] and dateTimes[1]).
    Scenario: a Rental order with date-times declared Requested, Start, End. The form opens with Starts=Requested, Ends=Start;
    apply accepts any two distinct date-times, so an owner who does not touch the selects binds the plan to the wrong interval.
    Why it is not FIX: the review text names both fields ("from the agreed “Requested” to “Start” (zone)", render.ts:1876), so
    the owner does not approve blind, and this form shows no preview panel of its own but the diff sentence is there.
    Suggested: no pre-selection (an empty first option the draft refuses), or pre-select by label.
P2. The review text does not name the customer, currency or quantity field (render.ts:1870-1877 names only start, end, zone).
    That render is older than this packet, but a form now picks those from selects whose first option is the default (customer =
    first required link, else first required text field, which can be the record's Name). A wrong customer or quantity field is
    not visible at Approve. Worth one clause in billingBindingSentence.
P3. The draft does not enforce what its own guidance promises. Guidance says each drafted line names a posting role when the
    invoice lists roles and a tax code when it is taxed; draftRatePlanBinding (billing-binding-draft.ts:334-353) only checks a
    role or code that is present. With the form's "None" role on a posting invoice, or a drafter that omits lines, apply refuses
    with the compiler's phrase, and for the drafter that refusal is final (CUSTOMIZE_BILLING_BINDING_INVALID: false). Both facts
    are already in the catalog (roleIds, taxed). Nothing wrong is authored; it is a dead end with a poor sentence.

TEST GAPS (most important first)
1. The form's posting-role and tax-code path is never exercised, and the "posting" variant is vacuous.
   test/unit/customize-forms.test.ts:370-374 lists { posting: true } in BILLING_CASES, but bindRatePlanMember({ posting: true })
   has no drafts.lines (billing-drafts-fixture.ts:324-327), and that member is one apply refuses: the fee note has a line role
   field (open-item-fixture.ts:733-738), so draftLinesProblem returns "every component names a posting role the document type
   allows". The repo's own tests treat it as the refused shape: test/compiler/billing-supply-seam.test.ts:194-196 asserts that
   sentence for { posting: true } without lines, and billing-binding-customize.test.ts only accepts posting with lines
   (DRAFTS, line 77). The screen stub only parses (customize-forms.test.ts:61-64), so the test passes on bytes that do not
   compile. Consequence: the one part of the form that binds a charge to a posting role, ratePlanSubmission's roleId/taxCode ->
   drafts.lines (customize-screen.ts:3191-3201), and the draft's roleId / taxCode checks against a real posting invoice, have
   no test that would turn red if they were wrong. (Read, not run.)
   Fix: make the case { posting: true, lines: [{ componentId: 'time', roleId: revenue }] }, add a taxed one with TAXED_LINES,
   submit roleId / taxCode through the form, assert the bytes, and apply the drafted member.
2. "Every listed choice applies" for the rate plan covers only the plain case (customize-forms.test.ts:438-476): customers and
   start/end pairs. Listed tracked slots, listed quantities and listed invoice/role pairs are never applied. Unlike line stock,
   this catalog has no trial apply, so a listed-but-refused choice is possible (P3; also a tracked slot not in the plan's
   service unit) and would not be seen.
3. The screen tests never apply what the form drafted; they rely on byte equality with a fixture member. That is sound only while
   the fixture member itself applies, which gap 1 shows is not guaranteed. One applyCustomizationPatches call on drafted[0] per
   screen test closes it for all three members.
4. S17 in rental-customize-discovery flips to drafter: true only because the kind is in the registry (line 298, check at 451-459).
   The path exists in production (see above), but no test drafts the change set (addRatePlanVersion then bindRatePlan) through
   the drafter; possession is covered as a single member only.
5. No test submits an empty or tampered value through the screen (empty zone, empty step, plan not JSON); the refusals are tested
   only on the draft functions directly.

WORDING AND SMALL ITEMS
1. A ZodError reaches the owner as raw JSON: the screen's catch shows error.message (customize-screen.ts:843-851) and the three
   Draft schemas parse before the sentence checks. Reachable only past the browser (empty zone, missing select).
2. The posting-role select shows raw role IDs (northstar.ledger:role.revenue) and is the union over all invoice types, not the
   chosen one (customize-screen.ts:3146); a wrong pairing is refused server-side with a sentence. A role chosen together with
   "No invoice" is dropped silently.
3. A record type whose only required text field is its currency, with no required link, is offered a form that can never succeed
   (customers = [currency]; the draft refuses one field in two roles). The filter at billing-binding-draft.ts:183-186 could
   exclude it.
4. Drafter catalog rows name the lines table `lines` while the draft input key is `lineTable` (decision recorded). The guidance
   bridges it; watch it in the owed live eval.
5. EVAL_CASE_EXCEPTIONS are dated 2026-12-10; the packet was written 2026-12-09 local.
6. formOffers swallows a catalog exception and shows no form (targets.ts safe()); a catalog bug would look like "nothing to
   offer".
7. Record: Status still "CI RUNNING", Gates cite e5606cfa4 and the record-claim head is 9846f1cc while the tip is b8c893ba4;
   refresh when CI concludes.

## Orchestrator ruling (2026-12-10T09:40Z)

MERGE.
