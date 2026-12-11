GO
(GO for the connection core and everything that does not post to the books. INT-7 is HELD until amendments 14-18 are met and INT-11 until amendment 23; they are not wave 1-3 work anyway.)

Read of origin/packet/INTEGRATIONS-DESIGN @ 936b01f8f (2 docs files) on base origin/packet/TRAIN-3 @ c3910fd26, migration top 0140. Read-only; nothing edited, no pnpm, no checkout, no subagents.

1. GENERIC BLOCKS AND REUSE
Yes in shape: one connection block (credentials, mappings, links, items, runs) used four ways; no connector table family. All 50+ cited files exist on TRAIN-3. Checked and true: ADR-0080 (framework, slots, "no vault outside demo" :101, service principal :98); import S1 limits 1 MiB/200/64 (record-import-csv.ts:12-17); suggestImportMapping :28, bindImportColumns :39, importResultDigest :202; receipts unique on declaration+sha256+mapping_hash+row range (0107:59-62); IMPORT refuses capability operations unless joinsRecordWriterContext (gateway :667, refusal at :1692-1693, the note says :1492); ledger.openingNotYet (0102:312); the manual journal path through ledger_apply_document_post (ledger-capability-executor.ts:44, :140-146); CONNECT-1 built Address and Maps only (0052/0058), as the note says; superviseWorkerPolls, 1 s; no "updated" event type (workflows.ts:8-42); runner off outside the demo (X42-RUNNER-ON gates G1-G8).
Wrong or not generic:
a. Only one citation is off: the IMPORT refusal line number (above).
b. Name law (test/architecture/first-party-names.policy.json, a Critical path): code in postgres-provider/src and db/migrations cannot add the names sales_order, shipment, customer_invoice or vendor_bill without widening the baseline, itself a Critical edit. Section 4.2/4.3 hard-wire those targets and shipment.external_reference, which also contradicts the note's own 3.4 ("no module gains an external-reference field").
c. The mapping is flat (path to field). Orders, invoices and bills have lines; no line mapping is designed.
d. Duplicates of other designs: the target-field function is FILL s1a's fillableFields (not built); the opening entry and open invoices/bills are already ONBOARDING-IMPORT S4/S5 and the "opening open items" packet ordered by ACCT-DOC-POSTING amendment 22; X16 plans its own message installation, intent and callback-inbox writers on CONNECT-1 (I found no message tables on TRAIN-3).
e. The Needs attention, mapping, connections and subscription screens are not said to be declared surfaces.

2. INVARIANTS
Good and controlled: links unique both ways, inbox dedupe, reconciliation gate, exact decimals, secret canary, host allow-list, webhook address guard, HMAC, company scope, confirmation, staleness (12 reds).
Missing (each needs a test and an expected-red):
- No stock invariant at all. To the unit: fulfilled quantity never above ordered/reserved, partial fulfilments sum correctly, never below zero, webhook racing the 15-minute pull, D7(b) at-import followed by a later fulfilment event.
- Locks: import.closedPeriod has a refusal but no red; nothing covers a books or stock close between rehearsal and commit.
- Double posting: "once per company and currency" for the opening entry has no red; a file run and a QBO run for the same cutover are not excluded.
- File rows: the 0107 guard includes mapping_hash, so the same file under a corrected mapping imports twice. Fix mapping also changes the idempotency key (it contains the mapping revision).
- Record write and link row are not stated to be one transaction (a crash between them duplicates).
- An older external revision arriving late must not overwrite a newer one.
- joinsRecordWriterContext is a static per-executor flag: once INT-7/INT-9b set it, any import on that channel can post to the ledger or ship stock with no reconciliation gate.
- Opening items must write no tax facts (else the GST/PST return double counts).
- Permissions: the service principal keeps writing after the confirming person loses the grant.
- Shopify: order total equals total_price has no red; "differs by more than one minor unit" lets a one-cent difference through, which contradicts I2.
- QBO opening will rarely reconcile as written: "Balance > 0" is today's balance while the cutover is a past date; credit memos, unapplied payments and vendor credits are not imported though the aging totals include them; the trial balance is home-currency while entries are per currency.

3. MIGRATIONS
Safe. INT-1 is additive (new tables, new schema, new worker role); with no connection nothing changes. Pre-tenant (ADR-0066). Conditions: a missing KEK file must not stop boot; INT-4 is not migration-free (0107 has CHECK(mode='create') and the mapping_hash index); INT-4 puts an Import action on every record type, which must appear only to people who hold that type's create grant; INT-7's ledger change must leave every existing post byte-identical.

4. PACKET SPLIT
Not parallel as drawn. Must be serialised:
- INT-2, INT-3, INT-5, INT-10, INT-4: all add operations and screens to one module (builder.ts, release app JSON, reader rungs, engines.manifest, capability-children.ts) and worker/route registration in apps/api composition root. Same finding as ACCOUNTING-STATUS-1 amendment 16: build side by side, land one at a time.
- INT-5, INT-10 with INT-1: connector-transport.ts and the fetch-site architecture test.
- INT-5, INT-9a, INT-10: the API route table.
- INT-6, INT-7, INT-8: the QBO adapter and its fixtures.
- INT-3 with FILL s1a (fillableFields, read()); INT-4 with FILL s2a/s2b, ONBOARDING S2, ACCT-BANK-1-S1 (record-import-*.ts, 0107) and LIST-FILTERS/LIST-SEARCH/REPORT-BUILDER (surface-runtime.ts export, list-declaration.ts).
- INT-7 with ACCT-DOC-CORE/RECEIVABLES/PAYABLES, close, GL-CLOSE-FX, MULTI-ENTITY ME-5 (ledger). INT-9b and INT-11 with INV-VALUATION, PROCURE-TO-PAY, PARTS-FROM-STOCK (fulfillment executor, inventory kernel).
Size: INT-1 (12 tables, RLS, definers, secrets, transport, harness, ADR) is two days: split. INT-9a (route, HMAC, inbox, OAuth install, orders with lines, pull) is two days: split. INT-7 is more than a day unless it only feeds the opening engine. The rest are about a day. FILL s2a is fifth in FILL's serial order, so INT-4 is not a day-3 packet.

5. OWNER DECISIONS
Sensible as recommended: D1, D6, D7, D11, D13. D2 and D3 are sensible but overrule written rulings (plan 10.4 rung 8 and the 2026-11-16 amendment "release-pinned, a workflow body"; ADR-0080:19 "a release pins mapping versions", :48 "the compiler checks every mapping"): the owner must say yes in writing before INT-1 merges. D3 does not name this conflict.
ACCOUNTANT: D5 (cutover date; mid-year profit-and-loss balances brought in or rolled to retained earnings; sales tax owing at cutover; stock value in the books with no stock value in 2rain unless INT-11 is built); D9 (whose tax figure is the record; zero tolerance); and a missing decision: a Shopify order as designed makes no invoice and no payment, so that revenue and tax never reach the books and the customer looks unpaid.
LAWYER: D12 (Intuit and Shopify developer terms, including any limits on sending merchant data to an AI model; app review lead time); D4 (customer sample values sent to a model provider); D10 and D8 (consumer personal data sent to any URL the owner types; party records made from shopper emails). D8 also needs a rule for guest orders with no email (one "guest" party, not a new party per order).

6. CONTRADICTIONS AND LIMITS
- ADR-0093 section 8 (ruled): opening items post Dr receivable / Cr opening_balance, live while open, by a rule the subledger owner declares. INT-7 invents an "opening balance clearing" account and a frozen residual. ACCT-DOC-POSTING amendment 19: no new role ID without the owner.
- ADR-0093:260: one company per QBO realm, platform-wide. INT-1's unique key is per company only.
- ADR-0093:287: QBO's own ADR and CONNECT-OUTBOUND-1 are still owed.
- ACCOUNTING-STATUS-1 amendment 17: AI limits are owner settings with a Recommended preset; new operations go in capability-children.ts. I5 hard-codes "a person confirmed it"; that matches the owner's 2026-12-11 words, so it stays, and D4's switch is the owner setting. platform.ai_settings exists only in designs (AI-EMPLOYEE, FILL s4b): INT-3 names who creates it.
- 90 s compile (TRAIN-3 measured 45.4 s): INT-4 derives an import declaration for every record type at compile, unmeasured.
- AI budget: section 3.3 reads as one model call per unmatched column (up to 64 columns); if so, spend is unbounded. The USD 1.50 cap in DRAFT-BUDGET-1 is the Customize drafter's; the proposer names no cap.
- PostgreSQL shard budget: no packet names its shard.
- X42 gate G7: no product writer grants a role to an automation actor, so the service principal exists only in the demo (consistent with D11; must be said in each record).

AMENDMENTS (each build packet carries the ones that name it)
All packets
1. Name law: no adapter, worker or migration names a first-party record type or operation. Targets and the operation run on an event are mapping data; shipped defaults live in packages/domain as presets. Use the link table, not shipment.external_reference.
2. Every screen is a declared surface in one Connections module; every new operation is added to capability-children.ts so the in-app AI can plan it. State in the record that real provider calls and the service principal are demo-only until SIGNIN-1 2b.
3. Name the PostgreSQL shard and seconds for each new test file.
INT-1 (split into INT-1a migration + definer functions + module mount, INT-1b secrets + transport + recorded harness + fetch-site test; 1b has no migration)
4. Owner yes on D2 and D3 before merge; the ADR note amends ADR-0080:19, :48, :101 and plan 10.4 rung 8 / 12.3.
5. One company per QBO realm platform-wide (ADR-0093:260), with a red.
6. Missing KEK: boot succeeds, connections report "not configured". Put the webhook transport in its own file so INT-5 and INT-10 do not edit the same file. X16/CONNECT message channels later land on these tables, not a new family.
7. Record write and link row commit in one transaction; the link decides "already imported" before the idempotency key; an older external revision never overwrites a newer one. Red for each.
INT-2
8. Each run rechecks the connection owner's live grants; a revoked owner pauses the connection (red). Needs attention actions run under the acting person's grants. Skip on a money item never lets a run complete. Store the fetched source snapshot (classified) so Replay is exact.
INT-3
9. Use FILL s1a's fillableFields and read(). If s1a has not landed, build that function once in FILL's module and signature; no second copy.
10. One batched model call per file or object kind, with a stated spend cap. A person confirms every mapping, as the owner said on 2026-12-11; whether a non-money mapping may ever run unconfirmed is an owner question, not built now. Word-bound the credential pattern ("sin" and "card" match ordinary headers).
11. Design parent-with-lines mapping (one level) before INT-6/INT-9a need it.
INT-5
12. Write the QBO ADR owed by ADR-0093:287, and say whether INT-1/INT-10 are the CONNECT-OUTBOUND-1 that line also owes. Check current Intuit and Shopify API documents before recording fixtures (Shopify's order API version and style in particular); mark hand-written fixtures as unverified against the live provider until D12 allows recording.
INT-4
13. After FILL s2a and ONBOARDING S2. It carries a migration (0107: mode='create', the mapping_hash index, one job per artifact, the 1 MiB artifact cap; "jobs of 200 under one run" does not fit the table unchanged). A file's rows are identified by file digest + row, not by mapping, so a corrected mapping cannot import twice (red). Import appears only with the create grant. Derive without lengthening compile, or record the measured compile time against 90 s. A derived import of a posting type must be refused (red).
INT-7 (HELD)
14. Becomes a QBO feeder into the one opening engine (ADR-0093 section 8, ONBOARDING S4/S5, ACCT-DOC-POSTING amendment 22). It does not lift openingNotYet itself, adds no role, and uses opening_balance; "clearing is zero" becomes "opening_balance nets to zero per currency".
15. Lands after ACCT-DOC-PAYABLES and after the opening engine; serial with all ledger work.
16. Import open credit memos, unapplied payments and vendor credits; read balances as of the cutover date, not today's Balance; refuse a multi-currency QBO company until GL-CLOSE-FX lands; request the accrual-basis report.
17. Reds: second opening run posts nothing; opening items write no tax facts; close between rehearsal and commit refuses; plus ONBOARDING's eight silent-harm controls by name. A held money run blocks books close and shows on the statements' coverage line.
18. Narrow joinsRecordWriterContext to an invocation bound to a cutover or connection run; red: a plain file import cannot post a journal entry.
INT-9a (split into 9a-i generic inbound route + inbox, 9a-ii Shopify orders)
19. Unknown connection, bad signature and oversize body give the same 401; body cap before HMAC. If Shopify's signing key is per app, red: a validly signed event from shop B sent to connection A's URL creates nothing.
20. Hold on any tax or total difference (no one-cent tolerance); red on order total = source total. Insufficient stock holds; never negative. The owner decision on invoice/payment (section 5) is answered before 9a-ii ships; refunds and returns are stated as out of scope and held.
INT-9b
21. Add the stock invariant and reds: partial fulfilments, over-fulfilment refused, pull-versus-webhook race, D7(b) then a later fulfilment, closed stock period. Same narrowing as amendment 18 for the fulfillment executor.
INT-10
22. Recheck the subscription owner's read grant at every delivery; DNS check on every attempt; payload field selection is an owner setting (Recommended: full record minus sensitive fields). Follow X16's standing-approval contract if it has landed; say so if not.
INT-11 (HELD)
23. After ONBOARDING S3 and the INV-VALUATION ruling; not optional for a business that keeps stock value in its books.

BUILD ORDER
Wave 1 (start now, in parallel): INT-1a; INT-1b; design-only: fold INT-7 into the one opening-engine design; owner answers D2, D3, D12.
Wave 2 (build in parallel, land one at a time in this order): INT-2; INT-5; INT-3 (needs FILL s1a or builds its function per amendment 9); INT-9a-i.
Wave 3 (build in parallel, land one at a time): INT-6; INT-9a-ii; INT-10.
Wave 4: INT-8 (after INT-6); INT-9b (alone in the inventory lane); INT-4 (when FILL s2a and ONBOARDING S2 are on main).
Wave 5 (serial, ledger lane): the opening engine, then INT-7; then INT-11 if wanted.

FOR THE OWNER
The design is the right shape: one connection block that QuickBooks, Shopify, spreadsheets and webhooks all reuse, and building its core can start today.
The QuickBooks opening balances must wait: three designs now describe the same opening-balance piece, and it has to be built once, the way the ledger ruling already says, after tonight's invoice and bill switch-over.
Your accountant needs to answer three things: the cutover rules for bringing over the books, whose tax figure counts on a Shopify order, and how a Shopify sale reaches the books (as designed it never does).
Your lawyer should read the Intuit and Shopify developer terms before you create the two developer apps, and confirm that customer data may be shown to the AI and sent to webhook addresses.

NOT VERIFIED: plan 5.13, 12.2, 12.5 and 12.10 (seen as search hits only; 10.4 rung 8 and the 12.3 amendment were read); the name-law baseline file and the rest of its policy; most line numbers in the note's section 2 beyond those listed in section 1; the neighbouring designs (GL-CLOSE-FX, INV-VALUATION, MULTI-ENTITY, PROCURE-TO-PAY, AI-EMPLOYEE, X16, FILL) were searched, not read in full; QuickBooks and Shopify API behaviour (cutover-dated balances, signing key scope, API version) is from memory, not from their current documents; whether X16/CONNECT-1 messaging or FILL s1a has landed on main since TRAIN-3; day estimates are judgement; scripts/check-records.sh was not run.

## Orchestrator ruling (2026-12-11)
GO for the connection core. Wave 1 launched now from origin/packet/TRAIN-3: INT-1a (migration, definer functions, module mount) and INT-1b (secrets, transport, recorded harness, fetch-site test; no migration). INT-7 (QuickBooks opening balances) folds into the single opening-engine design (OPENING-OPEN-ITEMS) and is HELD; INT-11 HELD per amendment 23. D2 and D3 taken as recommended (mapping as connection-scoped, versioned tenant data rather than a release-pinned workflow body) but they overrule ADR-0080 and plan 10.4 rung 8, so the owner is asked and nothing depending on them merges before the yes. D12 and the other legal items go to the lawyer before the Intuit/Shopify developer apps are created. Accountant: cutover rules, Shopify tax figure, how a Shopify sale reaches the books.

## Owner decision addendum (2026-12-11)
Owner reply 2026-12-11 ~03:06Z, verbatim: "Yes, as recommended" (answering: "Approve the purchasing and integrations calls as recommended?").
Approved: D2 and D3, mappings are connection-scoped, versioned, confirmed tenant data fenced to the release root (overrules ADR-0080:19, :48, :101 and plan 10.4 rung 8 / 12.3; amendment written by the OWNER-DECISIONS-2026-12-11 docs packet). Merge gate released once that amendment is on the train.
