GO
(GO with 31 amendments. The core is sound and the arithmetic checks to the cent. Only a new small packet BC-0 can start now;
BC-1 is blocked until the orchestrator rules amendment 1, and until IV P3 and P2P-3a have merged.)

Read of origin/packet/BILL-CLAIM-DESIGN @ 827ffb7a4 (2 docs files, 480 lines, no code) on base origin/packet/TRAIN-3 @ 5ea65f0fd.
Also read: AGENTS.md; M/0103 and the cited parts of M/0102, M/0104; open-item-schema.ts; ACCT-DOC-CORE's commit c928c240d
(migration 0141); the ACCT-DOC-POSTING (ec3ea7902), INV-VALUATION (57cd80ca8), PROCURE-TO-PAY (83313c0d7) and
ACCOUNTING-STATUS-1 design reads with their rulings and owner addenda; X22 amendments; ADR-0093 :421-424; kernel note; plan
:2253-2261 and :3577-3580. Read-only; nothing run. Only main, this packet and TRAIN-3 were fetched; the sibling branches
were read at the local refs named here and may be behind.

THREE INPUTS OF THE NOTE ARE STALE
a. ACCT-DOC-CORE has pushed its guard on its packet branch (not merged; c928c240d, 0141:203-208) with a different shape: a
   declared yes/no line field `counterRole.stockLineFieldId`, opt-in, which sees neither a receipt link nor the item. The
   note's own STOP 3 / D6 is tripped.
b. The owner already approved "bill-vs-receipt difference to a variance account" (INV-VALUATION owner addendum, 2026-12-11
   ~03:03Z). STOP 1 is no longer an owner question; only the dated ADR-0093 section 3 text is owed.
c. P2P-3 is now P2P-3a (engine) / 3b (surface). IV read amendment 34 (adopted) places this work after ACCT-DOC-PAYABLES and
   P4B at full quantity; note section 8 places BC-1 before both, with partial billing.

1. GENERIC BLOCKS AND REUSE: yes in design; two duplications, one false statement
Cited files exist and say what the note says: M/0103 :4 designated accounts, :15-18 empty claims view, :36-38 one writer call,
:40-51 mirror derivation, :116-119 digest, :120-126 claim check, :196 plan, :220-222 directStockCounter, :223-225 allowed roles,
:231-239 and :243-249 non-recoverable tax folded into line cost; M/0102 :430 internal body, :565 void writer call, :573
dispatcher; M/0104 :2 enrolment, :111 clearing must be accrued_liability, :149 valuedRefused; open-item-schema.ts :67 and
:130-141; catalog/definition.ts :34, :72-75, :358-369 ("Unset reads as stocked"); ADR-0093 :424 verbatim; X22 A7-A10, A12, Q3;
ai-draft-kinds.ts, customization/apply/, check-expected-red.sh, purchasing/definition.ts all exist.
The block is generic: canonical IDs only, two tenant-named fixtures, no first-party name, Customize member plus AI draft kind.
Not right:
- Two declarations for one fact: CORE's `stockLineFieldId` and this note's `stockLines`. One must survive (amendment 1).
- CORE's guard does not fail closed: a stocked item on a line whose flag is false posts to expense. I5 and R5 do not hold
  against the code that exists.
- "The writer is unchanged" (summary, 4.2) is false. BC-1 extracts the digest and BC-2 the mirror from ledger_write_entry;
  each is a CREATE OR REPLACE of the writer. The digest hashes `accepted`, which the loop at :81-115 builds (ordinality,
  resolved role, bigint amount), so a helper over :116-119 alone does not let an issuer reproduce it.
- `C/clearing-relief.ts` must share its rounding and allocator with P2P-1 match-variance and IV P1 (one, not three).
- BC-3's "web review block" is a hand-built page piece; P2P amendment 3 forbids it.

2. INVARIANTS: right in shape; I2 is wrong as written, nine gaps
Examples A-D recomputed and correct (54.77, 35.62, GRNI 0.00, variance 6.35, payable 90.39; B: 3333/3334/3333; R7 and R6 6.35).
Every invariant has an oracle and I1, I2, I4-I8, I10 have a red. I3 is a table CHECK; I9 has no red (re-run of existing tests).
No double posting: covered by the inherited core controls (grant consumed once, one issue disposition per bill) plus the
claim's unique key and one settlement per bill line. A second claim fails loudly, so it is an ordinary test, not a red.
Wrong:
- I2 "Rq = 0 <=> Rm = 0 always" is false with fractional quantities. Rm 5.00, Rq 10 kg, bill 9.99 kg: relief rounds to 5.00,
  leaving 0.01 kg with 0.00. The next bill then needs relief 0, which CHECK (clearing_minor > 0) refuses, so the last 0.01 kg
  can never be billed. Small amounts do the same (0.01 over 3 units).
Gaps (each needs a test, and a red where the harm is silent):
- Two lines of one bill on one movement: the order of "last takes the rest" is undefined; preview and post could differ.
- A claim admits the whole entry by digest. Nothing refuses a designated-account line (inventory asset, another clearing
  account) that no settlement explains, or a claim with zero settlements.
- Stock bill whose disposition is zeroTotal or booksNotStarted: no entry, so no clearing; unstated.
- Stored clearing account deactivated after a remap: the writer refuses ledger.accountInactive (:93); the receipt is stranded.
- A later credit to GRNI on the same movement (revaluation P6A, landed cost P2P-9) against an immutable amount A breaks I7.
- Bill dated before the receipt's accounting day: GRNI is debit-side between the two dates; I7 holds only "as of now".
- TypeScript relief and SQL relief have no differential test. The 10,000-sequence property test is not bounded to the budget.
- Closed books on void and on the receipt-reversal race (R10) inherited but not named for the claim path.
- Limits the owner will see, unstated: one bill line clears one receipt line only; a bill in a currency other than the
  receipt's refuses (no USD stock bills until FX); goods received before stock accounting was switched on have no
  entitlement and no exit.

3. MIGRATIONS AND EXISTING TENANTS: safe, with four conditions
New tables are additive; no production tenant (ADR-0066). Conditions:
- `billClaim.declarationRequired` at activation is a behaviour change by default: any release with a stock-accounting binding
  and a payable type on items would refuse its next activation, including the built-in bill until BC-4.
- `facts.claims` must be absent, not empty, when nothing is claimed, or every payable postingDigest changes and open reviews
  go stale. "Byte-identical" must cover the digest, receipts and refusals.
- No reader rung is named for `stockLines` or `itemPolicy`; an older reader must refuse them by name.
- "Unset counts as stock" with no declared item policy turns every item line of an enrolled company into a stock line, so
  service and freight lines refuse "choose the receipt". Fail closed is right; it needs a visible exit.

4. PARALLEL SPLIT: honest that it is serial; the queue list is incomplete and sizes are low
Pairs that touch the same files and must be serialised:
- BC-1 x BC-2 x IV P3 x P9A/P11 x GL FX-1/REVERSE-1/FX-3/FX-4 x ME-3a/ME-5 x REVREC SCHED-CORE-1: ledger_write_entry.
- BC-1 x BC-2 x ACCT-DOC-CORE (0141 now holds the latest open_item_post_plan and open_item_post_facts) x P2P-3a x P2P-9 x
  P2P-8a x ACCT-DOC-RECEIVABLES/PAYABLES x ME-3b x FX-3: open_item_post, open_item_post_plan, open-item-capability-executor.ts.
- BC-1 x IV P3, P4A, P4B, P6A: P3's retirement function and the claims view.
- BC-1a x BC-1b x P2P-3a: the shared stock-line SQL function and the issue-time refusal, if BC-1a carried them; amendment 12
  puts them in BC-1b so BC-1a stays out of the queue.
- BC-1 x ACCT-DOC-CORE x P2P-1 x every block lane: open-item-schema.ts, schemas.ts key list, reader-rung registry, compiler.
- BC-3 x P2P-1/3b x IV P9B, P11, P13 x BOM-1/3/5 x AI-EMPLOYEE: patch.ts, ai-draft-kinds.ts, apply.ts, agent catalog.
- BC-3 x IV P12 x FAB-GAPS-3 F5/F6: the reconcile read and the one cost-read permission.
- BC-4 x ACCT-DOC-PAYABLES x P2P-11a/b x every release-JSON lane: purchasing/definition.ts, app.authored.json, goldens.
- BC-5 x P2P-6, P2P-7, IV P4B: return route and IV's entitlement table.
- BC-2 x BC-3: drawn parallel; true only if BC-3 adds no SQL to BC-1's objects and BC-2 lands first on the migration train.
Size: BC-1 is two days or more (declaration + compiler + shared predicate + plan + claims + deferred check + writer helper +
retirement check + 8 reds): split it. BC-2 one day. BC-3 holds four things; split read from Customize surface. BC-4 half a
day. BC-5 depends on three unbuilt packets and changes IV's table; not buildable from this note.

5. OWNER DECISIONS
Sensible as recommended: D1, D5, D6 (after amendment 1), D7, D8, D9, D10, D11, D13.
- D2 partial billing: recommended is right. Suppliers split one delivery across invoices; full-quantity-only leaves those
  bills unpostable. It overturns adopted IV amendment 34, so the orchestrator rules it; it is reversible, not a one-way door.
- D3: already approved by the owner. ACCOUNTANT: for goods still on hand, should the difference go to stock rather than to
  variance (IV amendment 34 asks the same).
- D4 PST/RST into variance: ACCOUNTANT, and expect a "no". Tax that cannot be recovered is normally part of the cost of the
  goods; expensing it at the bill understates stock and moves cost of sales early. The design survives either answer (receipt
  cost may include expected PST through IV seam V1; the variance is then only the difference). Per plan :2253-2261 make it a
  declared setting with a Recommended preset, not a fixed rule.
- D12 charges expense or capitalize: ACCOUNTANT (freight-in; same open question as IV D6 and P2P D13).
- ACCOUNTANT, not asked: a bill dated before its receipt across a month end; received-not-billed goods at the cut-over date.
- LAWYER: none.

6. CONTRADICTIONS
- ACCT-DOC-CORE 0141 against note 3.2 (item a above). This blocks BC-1 until ruled.
- IV amendment 34 against D2 and against the BC-1 slot (item c). P2P read's issue queue has no slot for BC-1.
- "Writer unchanged" against IV amendment 2 and the FX and ME reads (one global writer queue): BC-1 and BC-2 are in it.
- "Whichever of IV P3 or BC-1 lands first" owns the digest helper, the union view and the entitlement table shape. P3 is
  already launched and its note defines none of the three (only "ledger_claimed_origins becomes real"), so STOP 6 will fire
  unless P3 is told now.
- ADR-0093 :424 ("exact ... separate confirmed resolution") until the dated amendment is committed.
- Owner ruling "restrictions are owner settings" (ACCOUNTING-STATUS amendment 17, IV amendment 3): the note hard-codes nothing
  new, but does not say the assistant may draft the bill and prepare the review. Confirmation stays with a person (0083:158).
- 90 s compile: BC-1, BC-3 and BC-4 add a member, a binding field and a declaration on the shipped release; no measurement
  is owed in the note (ADP amendment 16: 88-109 s on CI today).
- Records: packet record 77 lines, inside 80. No conflict with ADR-0066, the plan (:3577-3578 is what this protects) or
  ACCOUNTING-STATUS-1 beyond the coverage line (amendment 23 below).

AMENDMENTS (each build packet carries the ones that name it)
Orchestrator, before BC-1
1. Rule one stock-line declaration. Recommended: keep CORE's `counterRole.stockLineFieldId` as the declared flag and add
   `stockLines { itemFieldId, quantityFieldId, receiptLink }` beside it as one member; in an enrolled company a line is stock
   if the flag is true OR its receipt link is set OR its item has a movement in that company OR its item is not declared
   non-stock. CORE's refusal and BC's admission call the same SQL function. No second flag, no second refusal code.
2. Rule D2 (recommended: partial billing) and give BC-1b and BC-2 one slot in both queues. Recommended open-item queue:
   ACCT-DOC-CORE -> P2P-3a -> BC-1b -> BC-2 -> P2P-9 -> P2P-8a -> ACCT-DOC-PAYABLES -> P2P-11a (with BC-4). BC-1b does not
   wait for PAYABLES or P4B: it is proven on declared fixtures. Record that this replaces IV amendment 34's placement.
3. Tell the IV P3 lane now: create `stock_clearing_entitlements` and `stock_clearing_retirements` as note 4.1 (stored account,
   amount, quantity, currency, original entry and line); define `ledger_claimed_origins` as a UNION ALL with one arm; own the
   extraction of the digest (including the `accepted` normalisation) into one function; its retirement path locks the
   entitlement row in X22 A8 order (after the source entry, before closed-through). IV drops P14 and points here.
All BC packets
4. Any packet that replaces ledger_write_entry, open_item_post, open_item_post_plan or open_item_post_facts copies the latest
   body on its base (0141 or later, never 0103), names the earlier packets whose expected-red manifests it re-ran, and waits
   its turn in the shared queue. The record says "writer behaviour unchanged", with a golden test that existing entries
   keep their digests byte for byte.
5. Closed books refuse on issue, void and return; company-wall red on each new table; PostgreSQL files registered inside the
   shard time budget; property seeds bounded so the unit run stays inside its budget.
6. The assistant may draft the bill, pick the receipt and prepare the review under the person's grants; a person confirms.
   No other AI limit is hard-coded. Each new operation goes into capability-children.ts.
BC-0 BILL-CLAIM-ENGINE (new, wave 1, about half a day, not Critical, no migration)
7. `C/clearing-relief.ts` plus the BigInt oracle and property test, new files only. Imports the rounding and allocator that
   P2P-1 or IV P1 already owns, or is the one they import; P2P-3a's `expectedMinor` for an enrolled company calls it (D9).
8. Corrected I2: Rq = 0 implies Rm = 0 (one direction). Relief may be 0 when Rm = 0 and Rq > 0; the line then goes wholly to
   variance. Property test includes 18-decimal quantities, amounts of 1-3 minor units and interleaved voids. Red: the
   two-direction rule leaves an unbillable remainder.
9. Carries the dated ADR-0093 section 3 amendment as a docs commit, citing the owner's approval of 2026-12-11, with the
   note's recommended wording. BC-1b does not merge before it is on main.
BC-1a BILL-CLAIM-DECL (split from BC-1; about one day; no migration, no SQL; after amendment 1 and ACCT-DOC-CORE merged)
10. The declaration of amendment 1, binder, compiler checks, reader rung (an older reader refuses `stockLines` and
    `itemPolicy` by name). Existing releases compile byte-identical.
11. `billClaim.declarationRequired` is a compile-time Customize warning with a one-click fix here, never an activation
    refusal. The runtime refusal at issue (enrolled company only) is BC-1b's. It becomes an activation refusal in BC-4,
    once the shipped bill declares it.
12. The shared SQL stock-line function, its issue-time refusal and red R5 are BC-1b's (issue queue), so BC-1a stays out of
    the queue. Known window, accepted pre-tenant and written in BC-1b's record: between IV P3 merging and BC-1b merging,
    CORE's opt-in flag is the only guard, so a stocked item on an unflagged line can post to expense in an enrolled
    company. No real company is enrolled before BC-1b; a first tenant before it is a STOP.
13. Measure the Customize sandbox compile before and after on the rental and mfg discovery walks. 90 s and 1 GB do not move.
BC-1b BILL-CLAIM-ISSUE (about 1.5 days; Critical; 1 migration; after BC-0, BC-1a, IV P2 merged, IV P3, P2P-3a)
14. `facts.claims` is absent when nothing is claimed. Proof in the record: a non-enrolled company and an enrolled company's
    non-stock bill keep byte-identical plan digests, receipts and refusals.
15. Lines of one bill on one movement are relieved in ascending line ID with a running remainder; preview and post share it.
    Red: reversed order changes a cent.
16. Deferred check also refuses: a claim with no settlement; any designated-account line in the entry that the claim's
    settlements do not explain (inventory asset net must be zero; no other clearing account). Settlement CHECK becomes
    clearing_minor >= 0 for an original row. Red for each.
17. A stock bill that would dispose as zeroTotal or booksNotStarted refuses by name before any write (no entry, no clearing).
18. A clearing account with an open entitlement cannot be deactivated (or the bill posts to it as the void path does);
    R2 is extended to "remap, then retire the old account".
19. D10 is a BC-owned trigger on IV's retirements table, not an edit to P3's function, so BC-1b leaves the stock kernel
    chain. The trigger only refuses; the race (R10) is closed by P3's own entitlement lock (amendment 3). If P3 ships
    without that lock, BC-1b edits the retirement path after all and queues behind P4A.
20. Item rule stated and tested in the shared function: a line with no item is not a stock line; the refusal on a service
    line offers "mark this item non-stock"; the enrolment review shows how many items have no policy.
21. Differential test: SQL relief equals the TypeScript engine on the property corpus. R6 asserts the receipt's cost fact and
    pool input are byte-identical before and after the bill; the shipment form (80.00, not 86.35) is added when P4B lands.
22. State and test: one bill line clears one receipt line; currency mismatch refuses; a bill dated before the receipt's
    accounting day posts on its own date, and the reconcile is labelled "as of now".
BC-2 BILL-CLAIM-VOID
23. In the writer queue (mirror helper). Void of a held or never-posted stock bill writes no claim. R10 names the closed
    books case. A voided stock bill and a stock bill held as a draft are counted by the shared "missing from the books"
    read (ACCT-DOC-COVERAGE), not by a second count.
BC-3, split: BC-3a BILL-CLAIM-READS and BC-3b BILL-CLAIM-CUSTOMIZE
24. BC-3a: "Received, not billed" is a declared query on the general report form (ACCOUNTING-STATUS amendment 4); I7 names
    its terms for later GRNI credits (revaluation, landed cost) or refuses them while a settlement is live, agreed with P6A
    and P2P-9. One cost-read permission shared with IV P12 and FAB-GAPS-3. After BC-2 on the migration train.
25. BC-3b: Customize member `declareStockLines`, AI draft kind, agent catalog entry, and the review lines as a declared panel
    on the generic record page. No apps/web page code; a need for it is a stop. Serialised with the other patch.ts lanes.
    Until BC-3b lands the block is fixture-only; say so in BC-1b's record.
BC-4 BILL-CLAIM-BUILT-IN
26. Folded into P2P-11a (after ACCT-DOC-PAYABLES). Turns on the activation refusal of amendment 11. Compile measured as in 13.
BC-5 BILL-CLAIM-RETURNS
27. Not buildable from this note. It gets a short design addendum and its own read once P2P-6, P2P-7 and P4B have merged:
    the debit entitlement, the `kind` column on IV's table and the credit bound (ADP amendment 12) are decided there.
Owner settings and owed designs
28. D4 and D12 are declared settings on the stock-accounting binding with a Recommended preset, chosen after the accountant
    answers; BC-1b builds the recommended value and stores price variance and tax variance separately either way.
29. The price-variance tolerance and approval stay P2P-0/P2P-3a's; BC-1b builds no second hold.
30. `purchase_price_variance` comes only from IV P2; BC-1b merges after the owner has ratified the role names.
31. Orchestrator adds to the owed "switch stock accounting on with existing stock" design: goods received but not billed
    at cut-over. Until then BC-1b refuses such a bill `billClaim.entitlementUnavailable` with a message naming that step.

BUILD ORDER
Wave 1 (can start now): BC-0 BILL-CLAIM-ENGINE (engine, oracle, ADR-0093 text). Orchestrator rules amendments 1-3 today and
  passes amendment 3 to the running IV P3 lane.
Wave 2 (after amendment 1 and ACCT-DOC-CORE merged): BC-1a BILL-CLAIM-DECL. May run beside P2P-3a; they merge one at a time.
Wave 3 (serial, after BC-0, BC-1a, IV P2 ratified and merged, IV P3, P2P-3a): BC-1b BILL-CLAIM-ISSUE.
Wave 4 (serial): BC-2 BILL-CLAIM-VOID, then BC-3a READS. In parallel with both: BC-3b CUSTOMIZE.
Wave 5: BC-4 inside P2P-11a, after ACCT-DOC-PAYABLES.
Wave 6: BC-5 after its own addendum and read (needs P2P-6, P2P-7, IV P4B).
Honest length: about six lane-days for BC-0 to BC-3b, most of it waiting on IV P3 and P2P-3a.

FOR THE OWNER
The design is right: in a business that uses stock accounting, a supplier bill empties "Received, not billed" for exactly what it pays for and puts any price difference in one account, once, to the cent.
Only a small first piece can start today; the main piece waits for goods receipts to reach the books and for bill matching, and I found one rounding rule that had to be corrected before it is built.
Ask your accountant two things: whether PST you cannot claim back belongs in the cost of the goods rather than in the variance account (I expect yes), and whether a price difference on goods still in stock should go to stock.
Three limits to know: a bill in a different currency from the receipt cannot post yet, one bill line pays for one receipt line, and goods received before stock accounting was switched on cannot be billed this way until the start-up step is designed.

NOT VERIFIED: M/0083:140; M/0102:455-457 and :539; X22 line 70; the INV-VALUATION and PROCURE-TO-PAY note bodies beyond
keyword search (P3's entitlement shape and P2P-3's match row are taken from the reads, not found in the notes);
OPENING-OPEN-ITEMS, GL-CLOSE-FX and MULTI-ENTITY beyond keyword search; the other *-DESIGN branches not named above;
whether ACCT-DOC-CORE c928c240d is the lane's final shape (its tests and record were still to follow; local ref, not
re-fetched, and finding (a) and the BC-1 block rest on it); whether the sibling refs above are current; whether a retired
account can be reactivated; `mission-cadence`. Day estimates are judgement. Tax points are for the accountant, not rulings.

## Orchestrator ruling (2026-12-11)
GO, 31 amendments adopted. Amendments 1-3 ruled as recommended: (1) one stock-line declaration, CORE counterRole.stockLineFieldId plus one stockLines member, one shared SQL function for CORE refusal and BC admission; (2) D2 partial billing; open-item queue ACCT-DOC-CORE -> P2P-3a -> BC-1b -> BC-2 -> P2P-9 -> P2P-8a -> ACCT-DOC-PAYABLES -> P2P-11a (with BC-4), replacing IV amendment 34 placement; (3) IV P3 (INV-BOOKS-RECEIVE) creates stock_clearing_entitlements and stock_clearing_retirements per note 4.1, ledger_claimed_origins as UNION ALL with one arm, one digest-extraction function, X22 A8 lock order; IV drops P14. ACCT-DOC-CORE and INV-BOOKS-RECEIVE were already running when this was ruled: each gets a follow-up amendment lane on its own branch when it reports BUILT (amendment 1 to CORE, amendment 3 to IV P3). Wave 1 launched now: BC-0 BILL-CLAIM-ENGINE. Owner limits told: cross-currency bill vs receipt, one bill line per receipt line, pre-enrolment receipts.
