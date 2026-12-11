# LEDGER-REPORTS-1 · Read the books, open them and close a period

Lane L · X36 · Design for one Critical read · Main at `f980c37c2`.

An accountant can trace a trial-balance figure to its journal lines, explain a difference from a subledger, and see which day a confirmed close protects.
The reports cover native, accrual books in the selected company. In external-ledger mode the journal is a sync audit and the open-item subledger still serves aging and statements (ADR-0093 §7–9).
MISSES-AUDIT A1 and A2 belong here. A12 needs the activity and aging sources below. X38 owns collections and delivery.

## What exists and what the four lanes build on

Citations use repository paths. A migration number in a citation identifies the file starting with that number in `db/migrations/`. `C/` is `packages/canonical-model/src/` and `P/` is `packages/postgres-provider/src/`.
“P stack” means `origin/packet/G12-S4-POSTING-MEMBER` at `45f25fe3d`. Its migration numbers are branch-local. X35 refers to `origin/notes/X35-FIRST-PARTY-OPEN-ITEMS` at `d93e125cc`.

- Main has side plus positive minor units, an immutable journal, and monthly debit/credit totals per account and currency. Its line reader pages by entry and line number. Its balance reader returns the requested months without a page limit (0071:114–207,419–460).
- Main can post a reviewed manual draft and a declared untaxed receivable issue/void (0079:144–245, 0083:165–308). P adds the company account map and taxed receivables in 0086, payables in 0087, transition occurrences in 0088 and the issue review in 0089.
- X35 moves shipped invoices, bills, receipts and credits onto these same declarations and retires the old settlement path. Count each declared source once. Mark any still-legacy family outside posting coverage until it moves (`docs/design-notes/X35-FIRST-PARTY-OPEN-ITEMS.md:14–30,97–108` on X35).
- ACCOUNTING-1 specifies two first-party Semantic Queries in 1a-iv and then two general report extensions, in order, once REPORTS-1 s2 exists. The report binder currently rejects a read model and emits a generated collection (`docs/execution/packets/ACCOUNTING-1.md:73–80`, `C/declared-report.ts:130–172`).

## General blocks and their unchanged users

Each row describes one contract and where the same contract can be used unchanged. The last column gives its boundary in X36.

| Block | Most general form | Three users | Boundary here |
| --- | --- | --- | --- |
| Scoped read | A released query pages facts at a declared grain for one authorized owner and effective date. | Fabrication job costs, rental accounts, distributor accounts | One company and one snapshot per run |
| Statement rows | A declaration groups signed amounts by a typed hierarchy and computes rows from named subtotals in the same unit. | Handyman income, logistics expenses, fabricator equity | Exact sums and differences |
| Coverage | A source owner accounts for every visible input version and reports the pending work and exceptions. | Rental charges, distributor bills, logistics receipts | Only registered posting sources |
| Opening position | A confirmed cutover establishes a starting position, and later changes move the difference from the recorded position. | Fabricator cash, rental receivables, distributor payables | One cutover per company books start and destination |
| Period lock | A confirmed command moves an owner's effective-date boundary under the same lock its writers acquire. | Handyman month end, rental quarter end, logistics year end | One accounting date per company |
| Dated activity | An owner exposes dated increases, decreases and applications so a reader can reconstruct any covered day's open amount. | Repair invoices, freight bills, distributor credits | One party, direction and currency per item |
| Age bands | A report assigns a signed open amount to one declared band by the difference between two civil dates. | Fabrication collections, rental customer statements, logistics supplier runs | Contiguous bands plus explicit missing due date |
| Tax breakdown | A report groups frozen assessments and their reversals by versioned code, component, direction and unit. | Repair parts, distributor freight, handyman materials | Evidence and reconciliation only |

## The report contract

Use **first-party queries first, then declared reports over those queries**. S1 registers two company-scoped first-party read-model Semantic Queries over governed ledger reads, with one versioned binding. They work over today's posted facts, including manual journals. They read the accounts actually posted. P supplies the 1a-iii account-map dependency for the planned release.

S3 admits a registered read model as a declared-report source, then admits subtotal and computed rows as a separate variant. S4 composes the same contracts with different source owners.
The source declares its query and contract revision, row key and grain, date basis and historical horizon, currency/exponent, measures, dimensions, dependencies, grants and coverage. Only admitted, bounded plans can supply it.
The compiler checks dependencies, units, row grain and scope before lowering. Reject cycles, incompatible sums and fan-out. Generic compiler, query gateway, report provider and web List dispatch by declared contract. Domain IDs, field names and SQL stay with their owners.

Reuse verified report lookup, age dimensions, partition totals, signed continuation and List parameters (`C/declared-report-v2.ts:216–248`, `packages/compiler/src/declared-reports.ts:225–252`, `P/grouped-report-v2.ts:214–245`, `packages/runtime/src/declared-report.ts:208–280`, `apps/web/src/grouped-report.ts:10–46`).
Declare the source and computed rows as successive versioned report members per ADR-0089:115–117. Customize and its AI drafter may offer only the sources, measures and sections admitted for the serving release.
These are reads through the Semantic Query gateway. A drill-through rechecks the target's own grant. Export, if offered on a definition, uses the existing separate export permission and receipt (ADR-0089:35–45).

**Scope and dates.** Require the pinned tenant, environment, principal, release/fence, a single active working company and live read permission. Use `journal_read` for journal facts (`P/ledger-capability-executor.ts:53–69`, 0071:419–443).
Check stored company and dependency grants on every input, including a party label, account, source link, application, assessment, aggregate and cursor. Use scoped SECURITY DEFINER reads with fixed `search_path = pg_catalog, pg_temp`, RLS and function-only runtime grants. A foreign company and a nonexistent one return byte-identical unavailable responses before any rows, counts or suggestions.
An authorized optional missing due date can be labelled. A required withheld operand withholds the dependent report, including totals. Unknown coverage is labelled unavailable. A verified empty scope may show zero in an identified currency.

Accept inclusive civil `asOf` on every report and inclusive `from` on GL detail, P&L and the tax period. Validate dates and ordering. Compare stored accounting dates directly. The end of a date range is the start of the next company business day.
Resolve “today”, dated instants and the fiscal start via the applicable company calendar version with tenant fallback. Compare a SavedDateTime's instant. Pin calendar version, zone and day boundary. The generic tenant-only report horizon needs this company-aware input (0073:130–172,210–216, `P/grouped-report.ts:41–58`).
Use one authorized read-only snapshot per request and recheck live policy/fence before release. Seal the last complete ordering key with caller, scope, release, report revision, dates, calendar, filters and result/coverage version. Reauthorize each page. Bind to the facts and the proven coverage set, so merely reading the clock does not expire an otherwise valid continuation. A changed dependency or backdated entry requires a restart.

**Cost and mid-month dates.** Use checked monthly `ledger_balances` for whole months and raw lines only for the partial months at either edge. A range within one month has one remainder. For October 15, read through September plus October 1–15 exactly once.
A September 25–October 15 P&L reads only those two partial intervals. GL detail always reads lines. Aggregate in exact wide integers, then format with the stored currency exponent.

Extend the scoped SQL readers with company-leading date, account/currency and stable key ranges. Budget the monthly cells, edge lines and joins together using an indexed cap-plus-one probe before aggregation. Paging an unbounded balance result in the web process would leave the DB work unbounded.
Use the stricter declared limit or 10,000 candidate facts, 500 groups, 50 displayed rows/page, 2 MiB, 2 seconds per statement and a 5-second monotonic request deadline. The SQL line reader's separate maximum is 500. Over budget returns “Narrow the filter” with no partial total (ADR-0089:41–47, `packages/runtime/src/declared-report.ts:38–45`).

**What the totals cover.** Alongside every page show company, currency, effective dates, read instant, “Posted through T”, Unposted count with held subset, the current accounting closed-through date and the separately labelled inventory closed-through date. Distinguish “open” from an unreadable lock. Link scoped counts to reasons.
T is the last snapshot for which every visible in-scope source version has a recorded disposition. A held disposition is visible and unresolved. Entry number, last journal time and the balance projection's recorded horizon cannot prove T (ADR-0093:194–219,238–245).

For synchronous sources, check committed operations against their required posting receipts/dispositions. 0083:127–144,312–330 distinguishes posted, undeclared, books not started and zero total. A refused transaction rolls back. Do not count it as a held document.
For asynchronous sources, compare the released source/version inventory against dispositions in the same snapshot. Separate missing decisions, held versions and deliberate exclusions. Show last proven T plus lag. For an uninstrumented source show “Coverage unavailable” and its allowed scope label.
S1 can serve the posted journal under that label. S2 may enable Close only when each active source can prove coverage, recognition status and reconciliation for that company. Proved absence of a recognition rule is a determinate result.

## S1 · Trial balance and general ledger detail

Trial balance columns are Currency, Account code, Account name, Class, Debit balance, Credit balance. Use the chart's stable account ID for drill-through. Order by currency, account code under a stable collation, account ID, then the computed earnings row last within each currency.
For assets, liabilities and equity take cumulative debits less credits through the date. For income and expense take the fiscal year to date. Add **Prior years’ earnings** as the net income before fiscal start, credit for profit and debit for loss (ADR-0093:304–310).
Place the positive net in Debit or the magnitude of the negative net in Credit. Suppress known zero-net accounts by default. “Show zero balances” includes inactive and unused accounts in an explicitly selected currency. Include an inactive account wherever its balance meets the same display rule. An empty result invents no currency.
Footer for each currency shows whole-result debit, credit and difference. Only a complete zero difference earns “Balanced”. A failed tie shows the actual difference even when an account row is off-page. An incomplete posting horizon remains visible even when the posted figures balance. CAD and USD always have separate rows and checks. The owner ruled out conversion (ADR-0093:127–135,317).

GL detail columns are Currency, Accounting date, Entry number, Line number, Account code, Account name, Role, Qualifier, Kind, Source reference, Debit, Credit. Source reference comes from stored type/record/revision, when present and authorized. An opening or manual line can lack a source link.
Order by currency, entry number, line number. Seek on that tuple, retain the inclusive date filter, and support account drill-down. The existing line reader supplies the entry/line key and amounts. Add scoped chart and provenance reads (0071:100–140,433–448).

For an ordinary account/currency date-range inquiry show brought-forward balance before `from`, period debits and credits, and closing balance. Label the brought-forward basis. An income/expense drill from the trial balance starts at the fiscal boundary with zero opening YTD movement. The prior-earnings drill opens earlier income/expense activity. Currency formatting preserves integer minor units.

**Test it yourself.** In a fresh CAD book post Dr Cash 105.00 / Cr Revenue 105.00 on October 15 and another 7.00 on October 16. Run October 15. The footer is 105.00 debit, 105.00 credit, difference 0.00. Open Cash to see the 105.00 line. A USD 9.00 journal gets a separate 9.00/9.00 footer.

## S2 · Open the books and close or reopen a period

**Opening journal.** Use one confirmed opening-balances draft per company, cutover and currency. For an October 1 start, stage September 30 balances, for example Dr Bank 600.00, Cr Loan 250.00, Cr Opening balance equity 350.00.
The stored draft binds kind, currency, date, account, side and amount (`C/ledger-document-posting.ts:15–59`). Main explicitly raises `ledger.openingNotYet` and passes a literal manual kind (0079:205–226). P's replacement does the same and adds transition evidence (P stack 0088:63–99).

Extend that apply to resolve the stored opening option under lock, verify its cutover and the reviewed balancing residual against the company's `opening_balance` account, then pass `opening` to the same writer. A balanced import needs no zero-valued balancing line.
Keep the Ready revision, parent lock, exact minor-unit conversion, 2–200 positive lines, posted state, invocation receipt and document/ordinal uniqueness (0079:175–192,210–256). Only opening can precede books start. Even opening must clear the accounting lock (0083:27–41).

Reserve the cutover's non-control draft by tenant/environment/company/destination/books-start/currency. A retry or concurrent import addresses the same document. A fresh request or a copied draft cannot open the same book twice. Show the proposed offset at review. A retry with the original request can return its receipt. A second confirmation with a new request must refuse. A books-start move after the first entry already refuses (0074:156–166). Each cutover transaction calls the writer at most once (ADR-0093:232–237).

**Open AR/AP travel as items.** Capture each pre-start item's identity, party, due date, direction, currency and outstanding amount at cutover. The subledger owner's opening rule posts at books start. A CAD 120 open invoice debits AR 120 and credits opening equity 120. An 80 bill debits opening equity 80 and credits AP 80. Exclude both balances from the non-control import. The residual opening equity from those two items is a 40 credit.

Manual/opening draft lines aimed at control accounts still refuse. Add a narrowly admitted, owner-attested cutover posting using the ordinary journal writer, with source/version identity and books-start date. Verify that the locked item was open at cutover and ignore its already settled portion. Ordinary source rules continue to refuse a pre-start accounting date. Main admits control postings only for evidenced issue/void and Apply compares issue-entry status (0083:55–69,318–328; P stack 0087:56–70).
Treat the evidenced cutover posting as the item's posted opening position for Apply and Void. Its original pre-start issue never earns revenue again. A post-start void of the 120 invoice alone releases Dr Opening equity 120 / Cr AR 120 on the commit business day.

For an applied 50 receipt the invoice's live desired open position becomes 70 and the receipt's unapplied credit becomes zero. Issue has already posted Dr Cash 50 / Cr AR 50. Transfer the applied 50 between the two item positions atomically. Their combined control delta on Apply is zero.
Recompute both ends on unapply, credit or void, unwind original accounts after remaps and write only the remaining difference on its commit day. A date edit across cutover holds by name. Source revisions and dispositions make retries idempotent (ADR-0093:194–216,286–296).

S2 records effective-dated issue, void, cutover and both ends of apply/unapply at their writers. The close verifier needs the signed open position through the proposed day even when a later payment has already posted. S4 exposes that same history by party and age.

X37 supplies a reviewed mapping and stable source keys. Stage ordinary balances in this same draft and pre-start items through the owner's cutover operation. Persist the source-key-to-document/item mapping. Resume against its receipts after a partial import. Reconcile per currency before marking onboarding complete.

**Close and reopen.** Use the inventory workspace's Record commands, conditional Reopen, record ID/revision binding, Task review and explicit confirm. Its tests supply the advance-only/reopen-only and real posting observations (`packages/domain/src/inventory/period-lock-workspace.ts:22–64,95–120`, `test/postgres/period-lock-commands.test.ts:114–128,184–191`).
The generic command renderer already handles this composition (`apps/web/src/component-registry.ts:1294–1311`). Inventory provisions its own module row (0015:169–195). Ledger already has a company row and civil-date setter (0071:76–88,252–281). Keep both dates visible and separately owned.

Declare distinct confirmation-class Close and Reopen capabilities and grants. Review prior/proposed date, reason, snapshot, recognition through date, held items through date and reconciliation differences. Reopen strictly lowers the date. Close strictly advances it. Compare expected prior even if the company revision did not change.
Follow ruling A. The gateway issues an actor-, company-, action-, input digest-, revision- and release/fence-bound grant. The executor verifies it and attests via the issuer. SQL consumes the matching capability once, verifies live access and compares locked policy epoch and revision. The deferred check requires the successful trust receipt (0074:276–344,426–460, `P/ledger-capability-executor.ts:251–269`).

Wait for disposition coverage outside the exclusive lock. Under READ COMMITTED take the normal approval, pointer, policy and master locks (0074:397–416), then the company's closed-through row FOR UPDATE. Take the decision snapshot **after** acquiring it. Check all visible source versions in that snapshot, independently of their posting dates.
If a version lacks a disposition, release and retry after progress. Never wait for a poster while holding its company lock. An acknowledgement cannot waive missing coverage. Compare the projection with journal lines, and each applicable control balance with its subledger, through the requested day. Reuse the verifier for scheduled and close checks (ADR-0093:306–319). Refuse dated holds, incomplete due recognition or a known reconcile discrepancy through the requested day unless the person confirmed that exact exception set and count (ADR-0093:297–302).

A stale or unbounded reconcile cannot authorize a close. For large books, reuse verified results at a proven source version and check subsequent changes through the decision snapshot. Unknown checks block close. A changed exception set, prior date, policy or revision requires fresh review. Under the same row lock call `ledger_set_closed_through` and read back the result. Record old/new dates, actor, reason, snapshot, counts and acknowledged digest with the receipt. Reopen leaves the entries intact and makes eligible holds retryable.
The final accounting-day check belongs to the shared writer. Also use that same locked check where a declared post legitimately emits no lines. Preparation may warn early. It cannot authorize an apply after close.
Posters take source/rule locks and record first, company FOR SHARE, map, ordered accounts and balances, then counter last (ADR-0093:217–236). Close takes no posting-source, account or balance write locks. A poster with an earlier accounting date either commits before close checks or wakes to the new boundary. A later source commit with that date stays held or refuses on the synchronous path.

| Entry route | Authoritative check |
| --- | --- |
| Document post, including manual draft and non-control opening | Released binding → `ledger_apply_document_post` → `ledger_write_entry`, company FOR SHARE, refuse effective day ≤ closed-through (0079:223–230, 0083:27–41). |
| Declared open-item issue and void, including receipts and credits | Executor invokes `open_item_post` inside the source transaction. Issue uses the stored day, void the later of the company day and original entry date. Both recheck under lock, including zero-total dispositions, and every actual entry reaches the same writer (P/open-item-capability-executor.ts:581–598, 0083:243–305, P stack 0087:244–266,310–320). |
| Source-rule post, recognition, re-post, reclass and cutover adjustments | Each actual entry reaches the same writer. A blocked asynchronous difference stays held. A confirmed first-open-day adjustment is a new dated decision (ADR-0093:137–141,238–245,297–299). |
| X37 import, workflow and AI operator | Use the same released draft/open-item operation and recorded human decision. No direct SQL or CRUD grant exists for journal facts. Apply/unapply, if they generate a cutover difference, reach the same writer. Pure allocation emits no journal entry (*amended 2026-12-11, owner, GL-CLOSE-FX D1, [ruling](../execution/rulings/2026-12-11-owner-decisions.md):* settling a foreign open item posts realised gain or loss; ADR-0093's 2026-12-11 amendment). |

**Test it yourself.** Post the September 30 opening above and confirm it again. Bank shows 600.00 once. Close through 2026-10-31. A posted-type receipt dated October 15 refuses with 2026-10-31 and saves no issue or entry. Reopen through October 14 and confirm it again. The receipt posts once and the activity shows both date changes. The inventory cutoff keeps its own value.

## S3 · Profit and loss and balance sheet

Define account rows, class subtotals and result rows in the native report definitions. Group by the stored account kind's class. SQL calls revenue's class `income`. Tenant roles inherit their non-control parent class and normal balance. A tenant account such as “Crane hire” appears by class, regardless of its code or translated label (0071:33–42,100–112, ADR-0093:86–105).
P&L uses period movement. Revenue contributes credit less debit, expenses debit less credit. A debit discount reduces income. Show each account, class subtotal and net income = income − expenses. Normal side flags an abnormal balance. It never turns an actual negative into a positive.

Balance sheet uses cumulative assets (debit less credit), liabilities and posted equity (credit less debit). Include earlier unclosed net income under prior years' earnings and fiscal-year-to-date net income under current earnings, each exactly once. Posted retained earnings stays on its actual account.
The year starts on day 1 of the reporting calendar's fiscal start month in force for the as-of day (0073:130–142). Changing the reporting month changes the YTD split. It neither writes a closing entry nor moves either close date. Each currency checks Assets − Liabilities − Equity = 0.
Use each statement row's stable section/operand IDs for drill-through. Detailed accounts contribute once to totals. A subtotal displayed alongside its children is never summed a second time.

**Test it yourself.** Set April as fiscal start. Post Dr Cash / Cr Revenue 30.00 on March 31 and 105.00 on April 1, then Dr Expense / Cr Cash 20.00 on April 2. April P&L is 85.00. On April 2 cash is 115.00 and equity is 30.00 prior + 85.00 current. Trial balance reads Dr 115.00 cash + 20.00 expense = Cr 105.00 revenue + 30.00 prior earnings.

## S4 · AR/AP aging and the sales-tax summary

**Aging.** Read all released receivable/payable item declarations, including tenant types. The direction, charge/settlement side, party relation, amount, currency and optional due date come from the declaration (`C/open-item-schema.ts:17–62`). Legacy X35 families become eligible when switched.
Read one item at the as-of date from effective-dated issue, void, apply, unapply and cutover activity. A payment or credit counts from its own issue date. Applying it moves an equal amount off both open ends. A later void or unapply leaves the earlier report reproducible.

Today's mutable balance and live applications cannot reconstruct October after a November unapply (`P/open-item-capability-executor.ts:1306–1346,1529–1585`). Read the immutable activity that S2 captures with the item change. Persist its rows once, keyed by invocation/item/leg, including party, number, due date, effective day and original entry reference.
Use stored issue accounting day, actual void day, and company business day of apply/unapply, never earlier than either endpoint's issue. For existing items reconstruct from verifiable history or seed a dated, reconciled opening snapshot. Requests before proven history return “Historical balance unavailable” (ADR-0089:119–125).

Within direction and currency, group by stable party ID and declared age band. Example bands are Current (days ≤ 0), 1–30, 31–60, 61–90, 91+. Unapplied credits carry a negative sign in their own column. Show “No due date” separately. A hidden due-date dependency withholds the report.

Show the full-company reconciliation line for each currency and direction with signed subledger, GL control and difference (subledger minus GL). AR is debit less credit, AP credit less debit. Read all actual historical control accounts including retired/remapped ones. A party filter shows its own subtotal alongside a separately labelled authorized company check.
A pre-start, unposted or undeclared balance remains visible with its coverage and difference. Missing GL or item read authority withholds the check. For CAD 100 outstanding less 20 unapplied credit, AR is 80, GL is 80 and the difference is 0. Dropping the credit would show a 20 difference.

**Tax.** The catalog versions codes, rates and registration (0072:97–146). Read stored issue assessment, tax point, direction/effect, line code/version, component, frozen rounded tax and recoverable amounts, and withdrawal (0081:19–100, 0085:148–179). Rate selection, discounts, recoverability and billing recognition belong to their source owners.
Group by currency, code/version and component ID. At code level count each line's base once even if it bears GST and PST. Show taxable/exempt base, collected output, recoverable input, nonrecoverable input cost, and collected less recoverable **per component/jurisdiction**. Exempt and explicit zero-rate supplies keep their base. A missing component or allocation is unknown.
Take charges positive and credits negative in their declared direction. Use the frozen tax point for assessment/credit periods. For a void, show an equal opposite movement on the effective void day and retain its original assessment reference. A November void cannot erase an October sale.

Join once per assessment/component to its posted tax role/qualifier using the issue/void disposition and original accounts. Compare output with signed `tax_payable[component]` and recoverable input with `tax_recoverable[component]`. Reconcile on accounting dates and show a bridge for tax-point timing differences, nonposted assessments, manual remittances or other GL adjustments. Do not equate a tax period's net activity with a payable account's closing balance.

Component cents are rounded once for the document. Two codes can share one GST component. Have the tax owner freeze code shares at assessment. Distribute whole minor units from the stored weights by largest remainder, breaking ties by stable line ID. Conserve each component's cents and its recoverable/nonrecoverable split (0081:42–82, 0085:59–87).
Respect each frozen input line's nonrecoverable share and allocate the remaining recoverable cents from its eligible weights. Sum to code only after allocation. A component spanning codes without provable shares reports its exact total and “Code split unavailable”. Never repeat its total per code or re-rate history.
For example, two CAD 0.10 lines, codes A and B, sharing a 5% GST component freeze 0.01 in total. With equal weights and A's line sorting first, show A 0.01 and B 0.00. Rounding each separately would report 0.02. HST is another declared component under the same grouping.

Use G12 S2's taxed receivable postings and S3's payable postings after both land. Their qualified tax legs, actual map and nonrecoverable allocation are needed for the GL check (P stack 0086:178–235, 0087:149–194,268–320). S1 journal reads have no such dependency.

**Test it yourself.** Issue a CAD October 1 sale of 100.00 plus frozen GST 5.00 and PST 7.00, due October 1. October 31 aging shows 112.00 in 1–30. A November 1 applied receipt of 40.00 leaves that October row at 112.00 and November AR at 72.00, equal to its control.
Issue an October expense-coded bill for 60.00 plus GST 3.00 recoverable and PST 4.20 nonrecoverable. AP aging and its credit control both read 67.20. October GST shows 5.00 collected and 3.00 recoverable, net 2.00. PST shows 7.00 collected, 0.00 recoverable and 4.20 cost.

## X38 · Statements and collections

Expose party, item/direction, currency, stable activity ID, effective day, number, signed amount, application pair, historical open balance, due date, coverage and authorized drill target. Allow company/party/currency keyset reads in deterministic day/activity order.
A customer statement is opening balance before `from` + signed activity = closing balance, with the same as-of aging footer. Opening 80.00 + charge 112.00 − receipt 40.00 = 152.00. Applications explain which documents settled and contribute zero to the party total.

The overdue list selects positive outstanding charges past their due day and shows unapplied credit separately. X38 supplies definitions and collection actions. PR #34's aging-to-statement journey is a display example only (`docs/execution/packets/REPORTS-HOME-test-it-yourself.md:31–40` on `origin/packet/REPORTS-HOME`).

## Delivery, reader floors and name ownership

One fresh Codex build lane per numbered slice, in S1–S4 order. Stage the two REPORTS variants separately within S3. Gate S2's opening control rules on P's payable path and S4's first-party coverage on each X35 family switch. The observations above are the four slice checkpoints.

Use top+1 at integration for each affected family. Main already uses 0086 for stored computation, query 9, operation 16 and surface 70. P's 0086–0089 and some rungs collide. In the following table M, Q, O and S mean the **integrated** migration, query, operation and surface tops immediately before S1.
For example, against main alone the next migration/query rung would be 0087/10. Re-read both after P integrates. Register each new rung in `C/reader-rungs.ts:2–16,112–180`. Floor is the maximum required by declarations in that family. A floor never enables a feature. Omit new keys on unaffected definitions and projections. Recalculate the table if X35 or another packet lands between slices.

| Lane | Provisional migrations and floors | Capability and manifest ownership |
| --- | --- | --- |
| S1 | M+1 for scoped pages, indexes and coverage. Q+1 for the two query shapes on one binding. | Proposed `northstar.ledger:capability.ledger_report_read` with `journal_read`. Register its local name and proposed `C/ledger-report.ts`, `P/ledger-report-read-model.ts` and ledger read migration on the ledger row. |
| S2 | M+2 for close/reopen apply and opening. M+3 for dated item activity and cutover evidence used by the close verifier. O+1 for the new cutover binding and required executor support. Existing manual documents retain their floor. | Add `ledger_period_close` and `ledger_period_reopen` to the ledger row. Opening uses existing `general_ledger`. Register ledger operation SQL/executor and each cutover source adapter under its owner. |
| S3 | No storage change for statement layout. Reuse the classified account/month and edge-line source for the requested period and the fiscal-year split. Q+2/S+1 for a read-model report source, then Q+3/S+2 for computed rows in the strict report body/catalog. | Reuse `ledger_report_read` and source read grant. Admit both general report variants through canonical, compiler, runtime and List contracts with no domain names in them. |
| S4 | M+4 for scoped item history reads and indexes, M+5 for the tax owner's frozen split and scoped reads. Q+4 for newly emitted historical source contracts. Existing age bands need no new rung. | Proposed `open_item_activity_read` and `tax_evidence_read` with independent company grants. Add names/files on the open-item and tax owner's rows (review a tax row if new). Compose with the S1 control reader through registered sources. |

The ledger manifest row currently lists names but no files (`test/architecture/engines.manifest.json:132–170`). Include the exact touched owner paths in each build, including `C/ledger-document-posting.ts`, `P/ledger-capability-executor.ts` and replacement SQL where applicable. P also adds `ledger_map_put`.
Rule 19 applies even in build mode. Generic source dispatch receives registered contracts. An owner supplies its own facts. Cross-source presentation binds by typed keys and authorized dependencies without one engine importing another engine's vocabulary.

Each lane records every rule 21(c) deferred preceding-serving-binary proof in `2rain-missions/FIRST-TENANT-OWED.md` with actual family, renumbered rung and specimen release/query. Before first tenant, exercise the archived loader, named refusal and compatible real query. No proof is incurred by this note.
For changed SQL functions, retarget expected-red mutations to the latest body after P lands, retain every bound SQL parameter, and include every test matching changed refusal text in evidence. Use the released declaration for feature presence and preserve unrelated stored bytes.

## Eight silent-harm controls for the builds

| Break one thing | Observation that must fail |
| --- | --- |
| Drop the company predicate on journal facts | Give B a distinctive 971.00 entry in A's tenant/environment. A-only credentials reading A see none of it. Requests for B and a random company return identical bytes, including on continuation. |
| Substitute UTC date for company business day | In Edmonton with a 04:00 boundary, 2026-10-16 03:59 local belongs to October 15, 04:00 to October 16. An as-of October 15 run includes only the first of two distinct entries. |
| Coalesce a missing required input to zero | Remove evidence of a 3.00 recoverable share while keeping the assessed tax. The summary must withhold the affected result, including net and export. A proven 0.00 remains printable. |
| Omit the prior years' earnings row | Run the April example. Compare the full trial-balance debit/credit, the 85.00 P&L and 115.00 of equity with independently summed journal lines. A missing 30.00 must break the tie. |
| Read today's open balance for a past day | Post 112.00 in October and apply 40.00 in November. October AR must equal the 112.00 October control. A 72.00 historical result fails even if today's check balances. |
| Remove the writer's inclusive closed-date refusal | Close October 31. Submit a valid opening or manual draft on October 31 via the gateway so no earlier open-item preview can mask the mutation. Assert dated refusal, unchanged journal and draft. Exercise the other routes in the route table. |
| Move close's coverage check before its exclusive lock | Session A holds FOR SHARE with an uncommitted disposition for a held October item. B confirms a close reviewed with zero held. Wait until B is blocked on FOR UPDATE, then commit A. B must see one held and refuse. With B winning first, the October writer wakes to the new cutoff. |
| Remove the unique opening reservation | Concurrently confirm two distinct Ready drafts for one cutover/currency via operator and import with different request keys. Exactly one 600.00 reaches Bank. The existing per-document key alone lets both through. |

## Questions for the design read

1. When can the clerk rely on “Posted through”? Recommend a source-by-source disposition check at the read snapshot and a visible unknown state until it exists. Require a fresh proof under lock for Close.
2. How should mid-year onboarding handle open items? Recommend one reserved non-control draft per currency and one live, source-linked cutover position per item. Require a partially paid pre-start invoice to tie on both sides of cutover.
3. What should happen when a close finds an exception? Recommend explicit acknowledgement of the exact known set, with a fresh review if even one item changes. Unknown coverage cannot support a close.
4. How should a cent shared across tax codes appear? Recommend an evidence-owner split that conserves the assessed component, with a labelled unsplit total for older evidence. Confirm the void-period convention and show tax-point differences against the GL.
