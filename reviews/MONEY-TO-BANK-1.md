Verdict: REVISE
d680520a47281a285a19967042b4485cb491da5a

Read only; nothing was run. Diff daac0dec8..d680520a4 (six commits, no merge among them). I found no way for this diff to post a wrong amount, bank a payment twice in silence, cross a company, or widen a right. REVISE is for one part of the packet that cannot work, while the record says it does.

## Blocking
B1. **A payment type that "goes straight to the bank" can be drafted and saved, but never approved, so it can never go live.**
- Where: `packages/customization/src/linked-document-draft.ts`, `matchesLinkedDocument`, the settlement branch (`draftSettlement(authored, header.label, { target, applicationLabel, prefix })`). The packet did not touch it. It rebuilds the saved change from three words and leaves out `goesTo`.
- What happens: the owner opens the receipt form, chooses "Goes straight to the bank account", previews, saves, sends it for review. `customization-service.ts` #prepareRequest (line 4601) rebuilds the change with `undeposited_funds`; the saved one has `cash`; they differ. The other four matchers (refund, booked record, price rule, additions) do not fit it either. The answer is KIND_NOT_ADMITTED, "this kind of change cannot be reviewed this way yet". The assistant's draft with `goesTo: "bank"` ends in the same place.
- Why nothing went red: `three-in-one-money-in` puts the type "Bank transfers" into the release before the company starts (`extra: [transfers]`), so it never passes approval. The new unit test in `bank-receipt-selection.test.ts` compares form and drafter, but leaves out the `matchesLinkedDocument` line that the older test directly above it has. The contract test only asks that the form is not answered with 400.
- It fails closed: no wrong posting. But step 2 of the brief asks for this as configuration, and claim 4 ("The receipt form in Customize has ... goes straight to the bank account. The AI drafter can say the same") is untrue for any real company. The record's "Not verified" says only that it was not clicked.
- Fix: read the choice from the saved posting member (receivable credit whose only counter is cash means `goesTo: 'bank'`) and pass it to the rebuild; keep comparing the whole change, pins included. Do not accept a mix of both accounts.
- Tests, red first: (a) unit: `matchesLinkedDocument(base, reviewed)` is true for the bank choice, by form and by drafter; false when the account role alone is edited to any other role, when both roles are allowed, and for a supplier payment; (b) click it: choose the answer in Customize, publish, record a payment, Issue, pick 1010. (c) One control: the rebuild ignores the choice.
- Correct claim 4 and "Not verified" with what was then shown.

## Checked and found sound
- **Banked twice.** The once-only index `bank_deposit_items_once`, the check before it and the grant used once are unchanged (0199, 0211). A repeat, two people at once, and a deposit made again after its undo all end in those. The page's list uses the ledger's own candidates.
- **Voided after banking, and the reverse.** The void guard on the journal and the second void check after the locks in `bank_apply_deposit` are unchanged. A straight-to-bank payment never becomes a candidate (account kind `undeposited_funds` only). A void still mirrors the stored lines, so it returns to the account that was picked, also when the choice today would be another.
- **Undo.** Exact opposite of the stored lines; not before the deposit; refused in closed books by the writer; refused when matched in an open reconciliation or dated on or before a completed one (0204). Unchanged.
- **One currency, one company.** Refused in words by the page and again by the ledger. Another company's line is not found.
- **The plan function.** I compared 0231's `open_item_post_account_plan` with 0153's body: only the account lookup for an unqualified cash leg differs. The checks after it (active, cash kind, this company) and 0226's wrapper (not an account set aside for another company) still run on the picked account. The digest covers the account, so a changed pick is refused.
- **Where the pick comes from.** In a post it is the consumed grant of this very record; the transaction setting serves the review only and is cleared. Issue with application, issue paid from a credit, and hosted card collection pass through with no pick, as before.
- **Grants.** Three new functions to `north_star_runtime`, PUBLIC revoked, search_path set. `open_item_cash_choices` checks the person's own issue permission in that company; `bank_deposit_review` the existing deposit permission. No role, ledger role or account is made. The record says that holders of the deposit permission now see the undeposited balance.
- **Old designs.** Without the new choice the drafted change has the same members and roles; the form's empty answer is dropped.
- **Clean books.** Both trial balances are read on the page and in the ledger, whole: 55.00 / 55.00 and -33.00 / 33.00. The arithmetic is right.
- No industry word in runtime code.

## Not blocking
N1. **A payment moved to the bank by an ordinary journal can still be banked.** Dr 1010 / Cr 1050 75.00 by hand (the only way before for somebody who did not know the form): the page still lists 75.00 and says "in the books is CAD 0.00: CAD -75.00 different", then a deposit of 75.00 passes; Bank 150.00, 1050 at -75.00. It is said on the form, so not silent, and the record names the decision. But the review of the deposit does not repeat it. Cheap and worth doing now: when the deposit would take undeposited funds of that currency below zero, the review says so in one sentence ("this money may already be in the bank"). Test it with a journal; today's test only posts extra money in (+3.00), never out.
N2. Such payments have no way off the list except a void. The form shows the oldest 200, so 200 of them hide every newer payment. List it as a follow-up.
N3. "Void deposit" is now a choice of the last 50. An older deposit could be typed before and cannot be reached on the page any more; the code comment "still the ledger's to judge" is not reachable there. Say on the page that only the last 50 are listed, or keep a typed way.
N4. A request that names an account overrides the company's account map, although the record says the mapped account "is used without asking". Only a hand-made request does this, and the person still sees the account in the review. Refuse the pick when the map names an account, or say it.
N5. The kernel note has one long sentence for two guarantees; "Money moves only through a cash account a person can see" is wider than the code, which covers documents posting to cash, not journals. Narrow the words.
N6. Record: `three-in-one-money-in` "151 s", `-money-out` "222 s with three jobs beside it". At 1.7 to 2 times slower that is about 260 to 300 s and 380 to 440 s on GitHub, over the brief's 300 s for the second and near it for the first. The enforced ceiling is 1,100 s, so nothing goes red. The money-out tag (230 s) is a sandbox figure. Measure it alone; split bills from payment only if it stays above.

## Controls
- Every `original` of the seven new controls occurs once and removes what its claim names. `mtb-deposit-without-its-payments` and `mtb-banked-payment-offered-again` end in the same sentence; both are real.
- "Banked twice" in the ledger rests on the older `bank-deposit-once`, not run here.
- The seven older controls moved from 0153 to 0231: same text, once each, same mutation; no control that still names 0153 points into the replaced body. The lane did not run them: run them at integration.
- No older test, control or limit is weakened. The classified count goes up by six, as the new SQL controls do.

## Join notes
Migration 0231 is taken by several lanes; nine controls name it. Shards 208 to 210, the classified count (1578), `reachability-producers.ts`, the shared lists and the schema snapshot will clash. THREE-IN-ONE-1 changes the same helpers (`three-in-one.ts`, `three-in-one-setup.ts`); its table row on receipts staying in undeposited funds follows this packet. `matchesLinkedDocument` and the receipt form are also edited by other Customize lanes: keep the new choice when joining.

## Not verified
Every red and green run, times, CI, page layout. B1 is from reading the two code paths, not from running them; the first test in B1 settles it. How the assistant words its refusal when several cash accounts exist. Two real sessions banking one payment at the same moment: the older test writes the second item straight into the store, and I found no test that runs two deposits together; the unique index decides it by reading.
