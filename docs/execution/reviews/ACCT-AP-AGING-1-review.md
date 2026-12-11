VERDICT: FIX (2 numbered fixes, both on the new "payments in a period" read; no wrong figure found in the balances, bands or ledger tie-out)

FOR THE OWNER (plain words)
The supplier balances, the aging bands and the tie to the payables account in the books are right in the code, and a test would fail if they drifted apart.
The new "Payments made in a period" table has no test proving it stays inside one company, and nothing I read stops it quietly leaving out a payment saved without a date.
Turning on the customer version changes nothing for existing customer pages except that they also gain a "Payments received" period table, behind the same permission.
The page counts only documents a business declared in Customize; built-in Purchasing bills are not in it and the page gives no count of what is missing.

Read of origin/packet/ACCT-AP-AGING-1 @ 2630e3afa against its base aae9fe1a0 (6 commits, 29 files, no migration).
Read-only: nothing edited, committed or pushed; no pnpm; shared dir not checked out; no subagents.
NOT RUN: no test was executed by this review. The 6 expected-red reproductions and the 5/5 PostgreSQL parts are the lane's own report (record line 39). Full CI has not run on this branch.
NOT FOUND (for the orchestrator, not a packet defect): docs/execution/reviews/ACCT-AP-AGING-1-stop-ruling.md does not exist on origin/main, origin/packet/ACCT-AP-AGING-1, origin/packet/ACCOUNTING-STATUS-1 or any other local ref (git log --all on that path returns only the record commit), nor under /home/rvham/2rain-missions. The record itself says "stops: none". I read the design read (8e4da021c) and ACCT-TAX-RETURN-1-stop-ruling.md (9c5ef39a9) instead. Everything under question 7 is reported without sight of an AP ruling.

------------------------------------------------------------------
FIXES REQUIRED BEFORE MERGE
------------------------------------------------------------------
1. Payments read: company isolation has no discriminating test (Critical: company isolation).
   packages/postgres-provider/src/open-item-detail.ts, readOpenItemPayments, the line
   `WHERE i.tenant_id=$1 AND i.environment_id=$2 AND i.legal_entity_id=$3::uuid`.
   The code is correct as written. But the fixture's second company holds one bill and no payment, so deleting
   `i.legal_entity_id=$3::uuid` leaves all five PostgreSQL parts green. The `ap-company` control mutates the string
   `AND legal_entity_id=$3::uuid`, which occurs only in readOpenItemDetail (the balances read), not in the payments read.
   Fix: issue one payment in the second company dated inside November 2026, assert the first company's November
   table is still [['Maple Supply','CAD','50.00',1]] and the second company's shows only its own, and add an
   expected-red entry that drops the company predicate from readOpenItemPayments.

2. Payments read: an issued payment with no document date is silently left out.
   Same function: `i.<documentDate> >= $5::date AND i.<documentDate> < $6::date`. A row whose document date is NULL
   fails both comparisons and drops out with no signal. The function's own comment promises the opposite ("Every
   payment source must carry a document date, or the total is withheld, never partial"), but the guard is only on the
   declaration (`!item.documentDateFieldId`), not on the rows.
   What I checked: the document date is an optional role of declareOpenItem (customization/open-item-role.ts:46);
   the validator requires only that it is a date field, not that it is required (canonical-model/open-item.ts:722-731);
   the issue executor reads the stored document date only for a taxed item and passes NULL through
   (postgres-provider/open-item-capability-executor.ts:1018-1022, :1285). So for a payment type declared without tax,
   I found nothing that refuses Issue on an empty date.
   What I did not check: the SQL issue and posting functions (0076, 0083, 0094). A payment type that posts very
   likely cannot issue undated, since the journal entry needs a day; the exposure is then payment types that do not post.
   Fix: either return `unavailable` (or a counted "undated" row) when any issued, unvoided payment of the population
   in this company has a NULL document date, with a red; or show by test that Issue refuses an undated payment for
   every declared item and correct the comment to say where the guarantee comes from.

------------------------------------------------------------------
ANSWERS
------------------------------------------------------------------
(1) Balances, bands, unapplied payments and credits: right to the cent, per supplier, company and currency?
YES for balances and bands.
- Arithmetic is exact: stored numerics are read as text and summed as BigInt at the widest source scale
  (summarizeOpenItems, canonical-model/open-item-detail.ts:186-259); a row whose total minus applied does not equal
  its residual throws rather than rendering. The packet did not change this function.
- Partition is party + currency. A party with rows in more than one unrecognised currency gets "Unavailable (mixed
  currencies)", never a blended number.
- Open bills = residual of debit-side items in state open or partly settled; Unapplied payments and credits =
  residual of credit-side items in the same states; Net we owe = debit minus credit. Fixture: Maple 82.00 open,
  31.20 unapplied (20.00 payment remainder + 11.20 credit), net 50.80; Birch 112.00. Matches by hand.
- Bands are by due date against the company's business day: not yet due (age < 0), 0-30, 31-60, 61-90, 91+, plus a
  "No due date" bucket. Only debit-side residuals are aged; credits are not netted into bands, so the bands add up
  to Open bills, not to Net we owe. The heading "Age of open bills" says so.
- Two things a reader should know (both shared with the customer page, both disclosed in record line 21, not fixes):
  a. A bill due today sits in the 0-30 band but is NOT counted in "Overdue bills" (overdue is age > 0). So Overdue
     bills can be less than the sum of the four dated bands.
  b. This packet's tests place amounts in not_due, 0-30, 31-60 and 61-90 only. Nothing here exercises 91+ or the
     edges (0, 30/31, 60/61, 90/91). The band table is contiguous by construction (ageBandProblem), so I rate this a
     coverage gap, not a defect.
- Payments in a period: sum(total) of credit-side items that have an entered amount field (a payment, not a credit
  note), states open/partly settled/settled, by document date, `until` exclusive, grouped by supplier and currency,
  combined exactly across sources (combinePayments). Correct, subject to fixes 1 and 2. The from-inclusive and
  until-exclusive edges are not tested (the only payment is mid-period).
- Minor inconsistency: balances fold an unrecognised currency code into "No currency"; the payments table groups by
  the raw stored code. Not a wrong amount.

(2) Do the totals reconcile to the AP control account, proven by a test that would fail on divergence?
YES, for declared items that post.
- test/postgres/payable-account-balances.test.ts part 2 sums `net` over every supplier per company and compares it
  to credits minus debits on accounts of kind `northstar.ledger:role.payable` read straight from
  platform.ledger_lines, for both companies, and pins the first company at 16280 cents. The pin stops both sides
  being wrong together.
- The fixture makes the comparison meaningful: two bills, a partly paid bill, a supplier credit, a payment that is
  part applied and part unapplied, a payment issued then voided, a draft payment, and a second company.
- `ap-gl-reconcile` (drop partly settled) and `ap-company` (drop the company filter) are declared to turn this
  part red, and reading the code I agree they must.
- Limits of the proof: one currency (CAD); no voided bill; no voided payment that had been applied; no credit note
  applied to a bill. And it is a test-time proof only: the page itself shows no ledger tie-out or difference flag,
  so a tenant whose declared types do not post, or who has opening balances, gets no warning beyond the fixed
  sentence quoted under (7).

(3) Voids and payments: is any void counted wrongly?
NO void is counted.
- Balances: readOpenItemDetail selects only states open and partly settled. A voided or draft document is never in
  the balance. The voided Birch payment (40.00) is in the fixture; if it were counted Birch would read 72.00 and
  both part 1 and the ledger tie-out would fail.
- Payments made: the lane did not use the grouped-report member (which cannot filter on State). readOpenItemPayments
  filters the state column directly: open, partly settled, settled. Void and draft are excluded. `ap-payments-unvoided`
  adds the void state and is declared to turn the payments part red; the draft is excluded by the same assertion
  (no separate control, but adding the draft state would show Birch 25.00).
- The declared states are draft, open, partly settled, settled and void (open-item-schema.ts:90-97); there is no
  other issued state for the payments filter to miss.
- One behaviour to know, which follows amendment 14 as written: "unvoided" is evaluated at read time. A payment
  voided next month disappears from last month's "Payments made". That is the same shape amendment 8 fixed for the
  tax summary; amendment 14 did not ask for it here, so I do not raise it as a fix.
- No control mutates the balances read to admit void. The assertion exists; only the recorded red is missing.
  Fold it into fix 1's round if cheap.

(4) One member for both directions: does the receivable direction change AR or widen who sees it?
No change to AR amounts; no wider audience found; one visible addition.
- OpenItemAccountSchema.direction widens from the literal 'receivable' to the two-value enum: every existing
  receivable declaration still parses. Every new parameter defaults to 'receivable' (openItemAccountsHtml,
  accountAgingReport), and the receivable words are character-for-character the old literals, so existing customer
  pages and the REPORTS aging label ("Customer") render as before.
- Customer statements: statementTemplateIsBound now also requires direction === 'receivable'. That only refuses
  payable; receivable is untouched.
- The visible addition: every balances page, including an existing customer page, now ends with a "Payments
  received" From / Up to form and table. That discloses settled receipt totals, which the page did not show before
  (it showed open items only). It is read inside the same authorised call, so it needs the page permission, the
  list permission of each source List and the column permission of every operand, document date included. No new
  audience, but it is new content on AR and no test in this packet covers the receivable payments table.
- Exposure when a business turns the customer page on: authorizeOpenItemDetail demands, for the chosen company,
  the counterparty List permission, the query-boundary permission, the page's own permission, and for every source
  List its permission plus read on each field. Someone who cannot already read the customers, the invoices and the
  receipts in that company gets "View not available".
- Who receives the page's own grant at publish: the trail ends short of an answer. The permission is bound to the
  page by releasePolicyBindings (postgres-provider/serving-gateways.ts, action `aggregate`, permission
  `...:query.open_item_detail_<page>`), exactly as a report's is; customPermissionBindings (customization/apply.ts:254)
  carries tenant-authored permissions only and is not involved. The one grant writer I read
  (composed-application-runtime.ts:1473-1491) is the local demo provisioning, which grants every binding to its
  single role. I did not read the production grant path in current-policy.ts. None of it is touched by this packet,
  so a newly turned-on customer page is granted to whoever a newly published report is granted to.
- Local gates ran only the new payable PostgreSQL file. The existing AR and statement PostgreSQL suites have not
  run against this branch; the train's full CI is the first time they will.

(5) Permission and isolation; AI drafts only.
- Tenant and environment come from the issued view, never from the request. Company: the gateway issues a
  one-company read scope and the executor refuses unless that scope is exactly the requested company and the policy
  version still matches; then every SQL statement carries tenant, environment and legal_entity_id. The supplier
  join is tenant- and environment-keyed and company-keyed when the supplier type is per company.
- The clerk test (membership scoped to the first company, read of the second returns unavailable) covers the
  balances path. The payments path shares the gate, so a cross-company request is refused before SQL; what is
  unproven is the SQL predicate itself (fix 1).
- I found no cross-tenant or cross-company path in the packet's code.
- Period input: validated twice (web and gateway) as real civil days with from < until; values are bound
  parameters; identifiers go through escapeIdentifier. An invalid or half-filled period on the web page shows no
  table and no message (cosmetic).
- AI: the packet adds a draft kind (ai-draft-kinds.ts) and a targets line in the prompt (ai-draft.ts) only. The
  member is registered in CUSTOMIZATION_PATCH_KINDS (the admitted member kinds) and UPGRADE_PATCH_KINDS (kinds that
  replay on upgrade); neither is an auto-apply list. The web form posts `action=draft` and its button reads "Review
  balances page". No operation is added and the packet adds no path that applies the member without the existing
  Customize review and publish step; I did not re-read that pre-existing step. The page itself is read-only (runs
  in a read snapshot; part 1 asserts ledger entry and line counts unchanged). There is no scored AI eval for the
  member; it is filed as a dated exception (build-eval-cases.ts, 2026-12-11).

(6) Are the controls real discriminators?
Five of six are sound on reading; all six target the claimed line. Not run by me.
- ap-permission: removes the page's own permission from the check; the test revokes exactly that grant. Real.
- ap-company: real for balances; does not reach the payments query (fix 1).
- ap-gl-reconcile: real, and the 16280 pin makes it two-sided.
- ap-payments-unvoided: real.
- ap-direction: real at the member; note the compiler's binder is a second, independent refusal (tested by the
  hand-written population case), so the member control is not the only wall.
- ap-credit-sign: real, but it mutates summarizeOpenItems, which this packet did not write. It proves the existing
  engine, not new code. Fine as a kept red (amendment 13).
- Each of the six `original` strings occurs exactly once in its file (counted with grep -cF). Missing reds:
  payments company (fix 1), NULL payment date (fix 2), void admitted to balances, period edges.
- test/unit/customization-upgrade.test.ts gains one case: the receivable member replays on a new base and a
  destination that already has the page reports ID_COLLISION on the page's surface ID. Sound; it is the only test
  in the packet that applies the receivable direction through the upgrade path, and it reads no amount.

(7) Coverage line: does the page silently omit built-in Purchasing bills?
YES. What it shows, word for word, above the figures:
  "<company> · Declared open items · <business date> · <zone> · day starts <boundary>"
  "Balances cover the released open-item sources. Legacy and opening balances require reconciliation for this company."
What that means in fact:
- The population is every record type declared as an open item in Customize, of the page's direction, linked to
  the chosen counterparty type. Nothing else.
- No built-in module declares an open item (no `openItems` under packages/domain, apps/api or apps/web/release).
  Built-in Purchasing bills are therefore never in "Net we owe", and built-in Sales invoices are never in the
  customer page's "Net owed".
- The page gives no count of omitted documents, no "Posted through", and does not name the omission. The sentence
  above is fixed text that predates this packet and speaks of legacy and opening balances only.
- The supplier wording this packet adds ("Net we owe", "Nothing owed to this supplier.") reads as a complete
  payables figure. For a business that uses built-in Purchasing and also declares its own payable types, the page
  understates what it owes with no signal. A business that uses only built-in Purchasing cannot turn the page on
  at all (the member refuses: "No supplier bill, credit or payment links to this record type yet."), so that case
  is not silent.
- The ledger tie-out in (2) does not catch this, because built-in bills do not post either: both sides omit them.
I do not re-rule this. Amendment 5 names statements, tax return and close, not this slice, and I could not read
an AP ruling. Finding only: the record lists amendments 12, 13, 14, 16 and 17 and says nothing about amendment 5
or about built-in documents.

------------------------------------------------------------------
NOT BLOCKING (for the lane or a follow-up)
------------------------------------------------------------------
a. Once a balances page exists, declaring a further open-item type of that direction for the same counterparty
   makes the release fail to compile ("Select all released sources of this direction for this counterparty"), and
   the member refuses a second page. I found no Customize member that widens or retires the page. Fail-closed, so
   no wrong figure, but a business can get stuck. Read from code, not reproduced.
b. customizationTargets offers a counterparty when its relation is not retired; the member requires it active.
   A draft-lifecycle relation is offered and then refused. Cosmetic.
c. A supplier page with a selected supplier still runs the customer-statement block (history lookup, empty offers).
   No statement can be issued for a payable account, but check the supplier page shows no customer-statement wording.
d. Record claim block names head 741ac784f; the branch head is 2630e3afa (the record commit itself). Expected.

## Orchestrator ruling (2026-12-11)

FIX: apply fixes 1 and 2 (a two-company discriminating test plus control on the payments read; an issued payment with no document date is counted or refused visibly, never dropped) and any same-round notes. The missing AP stop-ruling file was a wrong path in the review prompt; there is no AP stop. Coverage: this page is per declared type ("Supplier balances for <type>") and covers that type's own documents, so amendment 5's missing-documents count is not required here; built-in Purchasing bills reach it once ACCT-DOC-POSTING lands. Confirm read after the fix round, then a train.
