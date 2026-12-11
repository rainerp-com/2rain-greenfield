# REVREC-ASSETS · One schedule that posts over time: deferred revenue, prepaid expenses and fixed assets

Design only. No code, no migration, no tests. Written 2026-12-11 on `origin/packet/TRAIN-3` `c3910fd26`.
Packet record: `docs/execution/packets/REVREC-ASSETS-DESIGN.md`. `M/` = `db/migrations/`, `P/` =
`packages/postgres-provider/src/`, `D/` = `packages/domain/src/`. Sibling designs read: ACCOUNTING-STATUS-1
(`origin/packet/ACCOUNTING-STATUS-1` `8e4da021c`), ACCT-DOC-POSTING-DESIGN (`origin/packet/ACCT-DOC-POSTING-DESIGN`
`0b4f6f3ff`), RUNNING-CHARGE-1 (`origin/packet/RUNNING-CHARGE-1` `5a11a9152`), BILLING-RULES-DESIGN (`70ff36d14`).
**GL-CLOSE-FX-DESIGN was not pushed when this was written**; §8 names the seams it owns, as assumptions it may
overrule. No repository skill is named "design"; this note follows the design-packet shape of LIST-FILTERS-DESIGN and
ACCT-DOC-POSTING-DESIGN and `mission-cadence` for the record.

Owner direction 2026-12-11: NetSuite level for small and mid businesses in about a week; building blocks, not
features; AI capability first. This note answers with **one engine** — a frozen, versioned table of dated amounts that
moves money from a holding role to a target role, one journal entry per due line, through the existing single writer —
and four users of it: deferred revenue, prepaid expense, depreciation and (memo only) Canadian CCA.

## 0. The owner's before and after

| Today | After the build |
| --- | --- |
| An invoice for a January rent issued on Dec 28 stays a draft: issue refuses an unearned supplied line (`M/0093:307`, `M/0094:269`) | It issues. The unearned part credits Deferred revenue; January's month end moves it to Revenue |
| A CAD 1,200 annual subscription can only be posted to Revenue on day one, by hand | Revenue appears 55.89 in January, 92.05 in February … 46.03 in the last fortnight; the total is exactly 1,200.00 |
| A 12-month insurance bill posts to Expense or to Prepaid and sits there | The bill line with role Prepaid and a cover period amortises itself monthly to the line's expense role |
| A truck bought on a bill is an expense line or a manual journal; there is no register | "Register as asset" on the bill line; place in service; monthly depreciation posts; the register shows cost, accumulated, net book value per asset; sell it and the gain or loss posts |
| Nothing tracks CCA | Each asset carries its CCA class; a tax-year CCA schedule per class (UCC, additions, disposals, recapture, terminal loss) prints for the accountant; it never touches the books |
| Close (when it exists) has nothing to check for recognition | Close sees "3 schedule lines due through Nov 30 are not posted" and refuses unless acknowledged (ADR-0093 §8) |

## 1. What exists today (cited)

**Journal and writer.** One writer `north_star_internal.ledger_write_entry(released, company, kind, date_basis,
currency, lines, provenance, original_entry)` (`M/0103:21-192`), granted to no role (`M/0103:194`); every caller is a
SECURITY DEFINER apply. It refuses: non-READ COMMITTED; **a second call in one transaction**
(`ledger.oneEntryPerTransaction`, `M/0074:31-55`); a civil date except for manual/opening and the open-item issue/void
reasons (`ledger.dateBasisRefused`, `M/0103:57-70`); closed books, books not started, before books start
(`M/0103:61-74`); inactive or misfit accounts and control roles outside their owner (`M/0103:94-108`).
Entries and lines are append-only for every role (`M/0071:208-214`); a deferred trigger keeps two lines and balance
(`M/0071:218-230`). Amounts are positive `bigint` minor units with a side; `ledger_minor_units` refuses anything finer
than the currency's minor unit (`M/0079:67-76`).

**Recognition is reserved, unused.** `entry_kind` already admits `recognition` (`M/0071:122`); the shape check makes
`recognized_through` non-null exactly for it (`M/0071:147`); the posting key is unique on (company, record, rule, rule
version, header revision, line-set version, currency, accounting date, recognized-through, kind) (`M/0071:152-155`).
ADR-0093 §2 lets a rule declare "recognition over [start field, end field) through a holding role"
(`docs/decisions/ADR-0093-ledger-and-posting-rules.md:50`) and §4 fixes the arithmetic: earned through day D =
floor(total × elapsed days / total days) in BigInt, the last period takes the remainder (`:132-134`). ADR-0093 §1 puts
billing-origin deferral in "slice 5" (`:25-29`). Nothing writes the kind (ACCOUNTING-STATUS: "Not started").

**Roles.** `ledger_core_roles` (`M/0071:33-71`) has `deferred_revenue` (Cr), `prepaid_expense` (Dr), `fixed_asset`
(Dr), `customer_deposits*`, `revenue`, `expense`, `other_income`, `other_expense`. There is **no accumulated
depreciation, no depreciation expense and no disposal gain/loss role**; `discounts_given` is the only contra role.

**Sources.** Open-item issue v2 posts receivables and payables by line role (`M/0103:196-271`). A payable line may carry
any non-control, non-tax role except inventory and cost of sales (`M/0103:218-224`), so a bill line can already debit
`prepaid_expense` or `fixed_asset` — and nothing follows. Billing supplies lines with a service period and
`earned_through` (`docs/design-notes/BILLING-1-s3b.md:36-41`, `M/0082`); ADR-0083 gives each line `servicePeriodStart`
and exclusive `servicePeriodEnd` (`docs/decisions/ADR-0083-period-and-usage-billing.md:58`); advance timing applies to
recurring fixed fees and time only, never meters (`BILLING-G8.md:8-9,31`). ACCT-DOC-POSTING moves built-in Sales and
Purchasing onto the same open-item path (its §2), so one source seam serves both.

**Periods.** One lock: `ledger_companies.closed_through` (`M/0071:76-85`); its setter `ledger_set_closed_through`
(`M/0071:273-280`) has no caller. Business days come from the company calendar (`M/0073:147-216`); fiscal start month
is on `ledger_companies`. ACCT-CLOSE-1 (ACCOUNTING-STATUS §slice 3) / GL-CLOSE-FX will own close and reopen.

**Timers.** No ledger timer. Claim-once patterns exist: workflow timers `FOR UPDATE SKIP LOCKED` with a unique result
row (`M/0036:152-165`), date registrations (`M/0097:128-263`), the booking sweep with a monotonic floor (`M/0059:103-125`),
all driven by `superviseWorkerPolls` (`P/worker-scheduler.ts:6-35`). **Every ledger write today consumes a
human-confirmed grant** (`ledger_consume_grant`, 15 minutes, `M/0074:321-342`); there is no automation principal.

**Cost objects.** A line may carry one company-scoped cost object on income and expense legs only (`M/0102:11-40`).

**Domain.** `D/bookkeeping/` holds the Books module (`definition.ts`), the manual journal draft (`draft.ts`), journal
inquiry (`reports.ts`) and the company workspace (`workspace.ts`). No schedule, asset or tax-depreciation code exists
anywhere (`git grep -i depreciat` on the tree: docs only).

## 2. The engine

**A schedule** is: one company, one currency, one total `T` in minor units, a **from** role and a **to** role (the
pair that each line debits/credits), a method, a period grid, an optional cost object, and a frozen list of **lines**
`(seq, recognizedThrough, amount)` whose amounts are positive (or zero, skipped) and sum to exactly `T`. Posting line
k writes one `recognition` entry dated `recognizedThrough_k`: Dr to-role, Cr from-role, amount_k.

| User | Created by | from (Cr) | to (Dr) | Default method |
| --- | --- | --- | --- | --- |
| Deferred revenue | Invoice line issued with a service period beyond the issue day | deferred_revenue | the line's own income role | daily (ADR-0093 formula) |
| Prepaid expense | Bill line with role prepaid_expense and a cover period | prepaid_expense | the line's declared expense role | daily |
| Depreciation | Placing a registered asset in service | accumulated_depreciation (new) | depreciation_expense (new) | straight line by month, or declining balance |
| Milestone / progress | Invoice line whose release is an event, not a date | deferred_revenue | the line's income role | event (§2.3) |
| CCA (tax book) | The same asset, tax book | — memo, never posts | — | CCA class pool (§6) |

Generic posting code names none of these users: a user is data (roles, method, source binding).

### 2.1 Methods — one pure function, cumulative and floored

Every method is written as **cumulative earned through line k**, `C_k`, a non-decreasing integer with `C_0 = 0` and
`C_n = T`; the line amount is `C_k − C_(k-1)`. Rounding happens once, on the cumulative, by floor, and the last line
takes the remainder by construction (`C_n = T` exactly). This is ADR-0093 §4's rule generalised; it makes replay
bit-identical and makes "the schedule total equals the source" a definition, not a check that can drift.

- **daily** — `C_k = floor(T × elapsed_k / D)` where D = days in [start, end) and elapsed_k = days from start through
  `recognizedThrough_k` inclusive. Exactly ADR-0093.
- **equalPeriods** — `C_k = floor(T × k / n)`. CAD 100.00 over 3 months: 33.33, 33.33, 33.34. Floor puts every
  leftover cent at the end, never the start.
- **straightLine (assets)** — equalPeriods over the depreciable base `T = cost − salvage`, n = useful life in months;
  first period by convention (§10 Q4).
- **decliningBalance(rate, switchToStraightLine)** — remaining book value after k months is the exact rational
  `B_k = cost × (1 − rate/12)^k` (BigInt numerator/denominator, no floating point); `C_k = floor(cost − B_k)`, capped
  so cost − C_k ≥ salvage; with the switch, from the first month where straight line over the remaining life exceeds
  the declining amount, the rest is equalPeriods over what remains; the final month of life takes the remainder to
  salvage.
- **event** — lines are not dated in advance; see §2.3.

**Worked oracle A (daily, the note's own golden table).** CAD 1,200.00 for [2027-01-15, 2028-01-15), D = 365, month-end
grid:

| through | elapsed | cumulative | line |
| --- | ---: | ---: | ---: |
| 2027-01-31 | 17 | 55.89 | 55.89 |
| 2027-02-28 | 45 | 147.94 | 92.05 |
| 2027-03-31 | 76 | 249.86 | 101.92 |
| 2027-04-30 | 106 | 348.49 | 98.63 |
| 2027-07-31 | 198 | 650.95 | 101.91 |
| 2027-12-31 | 351 | 1,153.97 | 101.92 |
| 2028-01-14 | 365 | 1,200.00 | 46.03 |

(13 lines; the omitted months are 101.92 or 98.63 except July's 101.91; sum 1,200.00.)

**Worked oracle B (straight line).** Cost 10,000.00, salvage 0, 36 months: 277.77, 277.78, 277.78, …, line 36 277.78;
cumulative after 10 months 2,777.77, after 36 exactly 10,000.00. **Declining balance 30%/yr monthly:** 250.00,
243.75, 237.65 (cumulatives 250.00, 493.75, 731.40).

### 2.2 Period grid

A line's `recognizedThrough` is the last day of a period of the company's grid, or the schedule's last day. v1 grid:
calendar months in the company calendar (`M/0073`), with the fiscal start month from `ledger_companies`. GL-CLOSE-FX
owns periods; if it introduces an accounting-period table, the grid reads it through one function
`ledger_period_ends(company, from, to)` (§8). Lines are computed at creation for the whole term and frozen.

### 2.3 Event release (milestones and progress)

An event schedule has a total and a list of **release points**, each a fraction `p_i/q` of T (q fixed per schedule,
Σ ≤ q) bound to a declared event: a record reaching a state (the WORKFLOW-3 transition occurrence, `M/0075`), or a
progress quantity (X31, `M/0114`, `M/0115`) crossing a fraction. When an event occurrence is recorded, the engine
appends a line with `recognizedThrough` = the occurrence's business day and `C = floor(T × Σreleased/q)`; the final
point releases to exactly T. Lines are still append-only; the occurrence ID is the line's unique source, so an event
delivered twice appends once. Percent-complete progress uses the same cumulative floor, so 33.3% then 66.7% then 100%
of 1,000.00 is 333.00, 334.00, 333.00 — never a cent lost or doubled.

### 2.4 Change after creation: versions, never edits

A schedule is changed only by a **revision**: a credit note on the source line (total down), an asset addition or
impairment, a change of life or method, or a suspension. A revision freezes the posted lines, computes
`remaining = T' − posted` and re-spreads it over the remaining unposted periods with the same function (prospective,
§10 Q5). If `posted > T'` (a credit larger than what is still deferred), the revision appends one **catch-down** line
that reverses the excess (Dr from-role, Cr to-role) on the revision's business day. The schedule keeps
`version`; the entry's `source_header_revision` is that version and `source_line_set_version` is the line seq, so the
ledger's own posting key also distinguishes every line.

### 2.5 Posting a line

`ledger_schedule_post(schedule, seq, run)` — one SECURITY DEFINER apply, **one writer call per transaction**
(`M/0074:31-55`), in the existing lock order (ADR-0093 §6 amended: the schedule row first as "the record", then the
company closed-through row FOR SHARE, the map, accounts, balances, counter last). It: locks the schedule FOR NO KEY
UPDATE; refuses unless the line is due (`recognizedThrough ≤` the run's through-day and ≤ today's business day), unposted,
and in the current version; resolves both roles through the account map at posting time (an increase; the catch-down
unwinds the accounts the earlier lines hit, ADR-0093 §6); passes `kind = recognition`, a **civil** date basis =
`recognizedThrough`, provenance `{sourceTypeId: <schedule entity>, recordId: schedule, sourceHeaderRevision: version,
sourceLineSetVersion: seq, ruleId: <method rule id>, ruleVersion, recognizedThrough, runId}`, and the schedule's cost
object on the income/expense leg; then inserts the posting row and advances `posted_through` / `posted_total` on the
schedule. The writer gains one branch: a civil basis for `recognition` when the provenance names a live schedule line
(`M/0103:57-70` today refuses it).

**Closed period.** A due line dated on or before closed-through is **held** "closed books" (never dropped, never
silently moved); the person may confirm "post on the first open day" (ADR-0093 §8), which posts the same line with
accounting date = first open day and `recognized_through` unchanged.

### 2.6 Runs, and who presses the button

A **run** is "post everything due through day D for this company" (or for one schedule). It is one confirmation-class
operation: the person sees the count and the total per currency and per role, confirms, and the run row is created by
consuming one grant (`M/0074:321-342`) with the digest of the exact line set. A worker (`P/worker-scheduler.ts`) then
posts each line in its own transaction, claimed `FOR UPDATE SKIP LOCKED` on the run's pending rows, each transaction
re-checking the run is open and the line is in its digest. A line created after the confirmation is not in the run. A
crash resumes from the pending rows. Unattended monthly runs need an automation principal (ADR-0080 N5 grant) — §10 Q1.

## 3. Generic blocks exposed (AI first)

Each block is a typed contract the assistant and Customize can call; none names a first-party vocabulary.

1. **Spread** (pure, `D/schedules/spread.ts`): `(total, currency, start, end, method, grid) → lines`. Used by the
   preview, by billing's running-charge column for "deferred so far" (RUNNING-CHARGE forbids a second formula, so this
   is the formula), and by budgets later. An assistant tool `previewSchedule` returns the table before anything posts.
2. **Schedule store + post + run** (platform, §2.5-2.6): any (from-role, to-role) pair of non-control roles of
   compatible class. Assistant tools: `listDue(through)`, `proposeRun(through)` (returns the confirmation preview; the
   person confirms), `explainLine(schedule, seq)` (inputs, formula, entry).
3. **Schedule source binding** (Customize member `declareScheduleSource`, versioned, optional): "when a line of type X
   is issued with role R and fields start/end (or an event binding), create a schedule from R to the line's target
   role field". First-party Receivables and Payables declare it as authored data; a tenant record type (a membership,
   a maintenance contract) declares the same. The drafter description is generated from the member schema.
4. **Event release** (§2.3): a schedule's release points bind to a WORKFLOW-3 transition occurrence or an X31
   progress fraction.
5. **Asset register** (first-party record type in `D/bookkeeping/assets.ts`, built on 1-4): asset, books (GL, tax),
   place in service, add cost, dispose. A tenant extends it with Customize fields (serial, location, unit link) like any
   record type; the unit link doubles as the cost object (X21).
6. **Reads**: schedule roll-forward (opening deferred + additions − recognised = closing, per role and currency), asset
   register (cost, accumulated, NBV as of a date), CCA schedule per class and tax year, and the **reconciliation**
   (schedule subledger vs GL balance of each from-role account), all as first-party read-model queries for the report
   variants ACCOUNTING-STATUS amendment 4 mandates.

## 4. Data model and migrations

All tables are platform tables in `platform`, RLS forced with no policy, grants revoked, written only by SECURITY
DEFINER functions with `search_path = pg_catalog, pg_temp` (the ledger pattern, `M/0071:462-481`); names are generic
(PRESS011 name law).

- `ledger_schedules` (tenant, environment, company, schedule_id PK; currency; total_minor; from_role_id; to_role_id;
  to_role_qualifier; method jsonb (closed shape, versioned); grid; start_day; end_day (exclusive); cost_object_set_id;
  source_type_id, source_record_id, source_line_id, source_revision (unique when non-null: one schedule per source
  line); state `active | suspended | completed | cancelled`; version; posted_total; posted_through; created receipt).
  Checks: total > 0; from ≠ to; posted_total ≤ total.
- `ledger_schedule_lines` (schedule_id, version, seq; recognized_through; cumulative_minor; amount_minor ≥ 0; event
  occurrence id nullable unique; superseded_by_version nullable). Insert-only; the only update is setting
  `superseded_by_version` on an unposted line inside a revision. Deferred trigger: for each (schedule, version) the
  lines' amounts sum to `total_v − posted_at_revision`, cumulatives are non-decreasing and the last equals the total.
- `ledger_schedule_postings` (schedule_id, seq PK; entry_id unique FK to `ledger_entries`; run_id; posted_at).
  Immutable. Deferred trigger: `ledger_schedules.posted_total` = Σ posted line amounts (signed for catch-down).
- `ledger_schedule_runs` (run_id; company; through_day; line_set_digest; grant_id unique; state `open | done`;
  counts) and `ledger_schedule_run_lines` (run_id, schedule_id, seq; disposition `pending | posted | held:<reason>`).
- `ledger_schedule_due(company, through)` read: due-but-unposted count and total per currency — **the read close
  calls** (ADR-0093 §8, §8 below).
- Assets (packet ASSET-REGISTER-1): `ledger_assets` (asset_id; company; currency; source bill line or opening;
  in_service_day; state `draft | inService | disposed | writtenOff`; class field) and `ledger_asset_books` (asset_id,
  book `gl | tax`; cost; salvage; method; life_months; schedule_id for gl). Cost on the GL book equals the posted
  fixed_asset debit of its source line (base plus frozen non-recoverable tax, `M/0094`), read from the entry, not typed.
- CCA (packet CCA-1): tax catalog rows `tax_cca_classes` (class, rate, method, first-year factor by available-for-use
  date range, append-only dated versions — TAX-EVIDENCE-1's pattern, `M/0072`) and per company `tax_cca_pool_years`
  (class, tax year, opening UCC, additions, proceeds, CCA claimed, recapture, terminal loss) — memo, no ledger rows.
- **Roles (one-way door, §10 Q2):** add core roles `accumulated_depreciation` (asset class, normal Cr, contra, owned
  by the schedule engine like a control role so manual journals cannot post it), `depreciation_expense` (expense, Dr),
  `asset_disposal` (income class, either sign — gain credits, loss debits). Starter chart v3 adds three accounts.

Migrations, one per packet that needs it, numbered at merge (`scripts/renumber-migrations.mjs`): SCHED-CORE (tables,
writer branch, post, run, due read), DEFREV-1 (receivable plan change), PREPAID-1 (payable plan change),
ASSET-REGISTER-1 (roles, starter v3, asset tables), ASSET-DISPOSE-1 (disposal apply), CCA-1 (catalog + pools).
Pre-tenant (ADR-0066): no backfill; a refused transition re-baselines.

## 5. Sources: how a schedule is born (and dies)

**Deferred revenue (ADR-0093 slice 5).** The receivable plan (`M/0103:196-271`, ACCT-DOC S1 replaces it) splits each
line with a service period `[s, e)` into the part earned through the issue day (credits the line's income role) and the
rest (credits `deferred_revenue`), using the same Spread so the split equals `C` at the issue day; it creates the
schedule for the rest **in the same transaction, as rows, not as a second ledger entry** (the issue entry already
carries the deferred credit). `openItemPost.unearnedSuppliedLine` (`M/0093:307`) then applies only when the binding
declares no schedule source. Tax is unchanged: output tax is due at the tax point of the invoice, not on recognition.

**Prepaid expense.** A payable line with role `prepaid_expense` and a cover period creates a schedule from
`prepaid_expense` to the line's declared expense role (a required second role field; the binding refuses a prepaid line
without it). The prepaid amount is the line's posted debit (base plus non-recoverable tax).

**Fixed asset.** A payable line with role `fixed_asset` posts as today. "Register as asset" (a confirmed operation on the
issued bill line) creates a draft asset whose GL cost is that posted debit; one asset per line in v1 (§10 Q6). Opening
assets at books start enter cost and accumulated depreciation by hand; the opening journal carries the balances; the
schedule starts at books start over the remaining base and life.

**Void and credit.** A void of a source whose schedule has posted lines would leave deferred revenue overdrawn by the
mirror. So: **void refuses** (`schedule.postedLinesExist`) until the person runs "Reverse recognition", which revises
the schedule to total 0 and posts one catch-down line; then void mirrors the issue exactly and the schedule is
`cancelled` with Σ = 0. A void with nothing posted cancels the schedule in the void's transaction (rows only). A
credit note selecting a deferred line revises the total (§2.4).

**Disposal.** Dispose(asset, day, proceeds): (1) post the depreciation due through the disposal day (convention §10 Q4)
— its own transaction; (2) the disposal entry in the next: Dr accumulated_depreciation (all of it), Cr fixed_asset
(cost), Dr/Cr asset_disposal for the difference against proceeds, and the proceeds leg Dr to a clearing or cash role
the person picks (or the asset sale invoice line uses role `asset_disposal` so the proceeds credit lands there and the
disposal entry carries only cost and accumulation). The asset's state carries `disposing` between the two so a crash
resumes. Oracle C: cost 10,000.00, 36-month SL, disposed after 10 months for 8,000.00: accumulated 2,777.77, NBV
7,222.23, gain 777.77. Write-off is disposal with zero proceeds.

## 6. Canadian CCA, tracked separately

CCA is a **tax book**, not a ledger: it never writes `ledger_entries`. Per company, class and tax year: opening UCC +
net additions − proceeds (lesser of cost and proceeds) − CCA = closing UCC; CCA = UCC × rate × first-year factor on
net additions (the half-year rule, and its accelerated-investment variants, are dated catalog data the accountant
confirms — this note states no rate as law); short tax years prorate by days; a negative closing UCC is recapture and
a class with no assets left and positive UCC gives a terminal loss. Illustrative oracle D (factor 0.5, class at 30%):
truck 50,000.00 → year 1 CCA 7,500.00, UCC 42,500.00; year 2 CCA 12,750.00, UCC 29,750.00; sold in year 3 for
35,000.00 → recapture 5,250.00, UCC 0. The claimed CCA per year is a person's choice up to the maximum (an input).
Only CAD assets join CCA in v1 (§10 Q7).

## 7. Invariants that must hold to the cent

1. **Total equals source.** Σ lines of the current version + Σ posted lines of earlier versions = schedule total =
   the source amount (the deferred credit of the issue entry, the prepaid/asset debit, cost − salvage). Deferred
   trigger plus a check against the source entry's line at creation.
2. **Rounding lands last.** `C_n = T` exactly; amounts are differences of floored cumulatives; no line is negative
   except a catch-down; for `equalPeriods` every line is floor(T/n) or floor(T/n)+1 and the excess cents sit at the end.
3. **Nothing posts twice.** `ledger_schedule_postings` PK (schedule, seq) and `entry_id` unique; the ledger posting
   key carries (record = schedule, header revision = version, line-set = seq, recognized-through); a run line is
   claimed `SKIP LOCKED` and its posted disposition is unique; an event occurrence appends one line.
4. **Nothing skipped.** A run's posted + held = its digest's line set; `ledger_schedule_due` is what close reads.
5. **Subledger = GL.** For each from-role account and currency, Σ (total − posted) over active schedules that hit it =
   the GL balance contributed by schedule sources; for assets, Σ cost = fixed_asset balance from registered lines and
   Σ accumulated = the accumulated_depreciation balance (exactly, since only the engine posts that role).
6. **Book value floor.** Accumulated depreciation never exceeds cost − salvage; DB never crosses salvage.
7. **Company and tenant walls.** A schedule, its source, its accounts and its cost object share one company (composite
   FKs, as in `M/0071:181-182`).
8. **Determinism.** Spread is a pure function of stored inputs; re-running it on a schedule's stored inputs reproduces
   its stored lines byte for byte (a nightly verifier, like the balance projection's).

## 8. Seams with parallel lanes

- **GL-CLOSE-FX (owns periods and locks).** It owns closed-through, close, reopen, any period table and FX. This engine
  reads `closed_through` through the writer (unchanged), exposes `ledger_schedule_due(company, through)` for close's
  "recognition has run through the date" check (ADR-0093 §8), and reads period ends through one function it may
  supply. Deferred revenue, prepaid and assets are non-monetary: no revaluation applies to them; a schedule stays in
  its source currency. If GL-CLOSE-FX adds a home-currency amount per line, the schedule line gets it from the same
  rate as the source entry — its decision, not this one.
- **ACCT-DOC-POSTING S1/S2** replace the receivable and payable plans; DEFREV-1 and PREPAID-1 edit the same plan
  functions, so they run **after** S1 and S2 respectively (or are folded in if those have not started).
- **ACCOUNTING-STATUS amendments 3-5**: statements subtotal by role, so the new roles need their statement sections
  (accumulated depreciation under fixed assets; asset_disposal in other income); "posted through" counts schedule
  lines held.
- **BILLING / RUNNING-CHARGE**: billing keeps drafting lines with service periods; the running-charge column may show
  "deferred" by calling Spread. BILLING-RULES progress billing (`schedule` kind of X5 `bill.lines`) bills; this engine
  recognises — they meet only at the issued line.
- **Kernel**: SCHED-CORE, DEFREV-1, PREPAID-1, ASSET-DISPOSE-1 all enter `ledger_write_entry` or the open-item plan:
  serial with each other and with any other ledger-writing lane (`AGENTS.md` §3).

## 9. Refusals (by name)

`schedule.totalMismatch` (lines ≠ total) · `schedule.notDue` · `schedule.alreadyPosted` (replay returns the entry
instead when the run matches) · `schedule.versionStale` · `schedule.roleMisfit` (from/to not non-control, or classes
incompatible: deferral needs liability→income, prepaid asset→expense, depreciation contra-asset→expense) ·
`schedule.unrepresentable` (total not whole minor units) · `schedule.periodEmpty` (end ≤ start) ·
`schedule.postedLinesExist` (void before reverse) · `schedule.runChanged` (line not in the confirmed digest) ·
`schedule.sourceUnposted` (source entry missing) · `schedule.foreignCompany` · `asset.notInService` ·
`asset.disposed` · `asset.salvageExceedsCost` · `asset.costNotFromLine` · `cca.currencyNotCad` ·
`cca.classUnknownForDate` · held (not refused): `closed books`, `account inactive`, `unmapped role`.
`ledger.manualControlRole` extends to `accumulated_depreciation`.

## 10. Owner decisions (each with a Recommended choice)

- **Q1 Who runs month-end postings?** (a) a person confirms "post through Nov 30" (one confirmation per run);
  (b) unattended on the first business day. **Recommended: (a) now**, (b) when the ADR-0080 automation grant lands —
  every ledger write is human-confirmed today and a run is one click.
- **Q2 New permanent core roles** `accumulated_depreciation`, `depreciation_expense`, `asset_disposal` (one-way door:
  core role IDs never change). **Recommended: add all three**; tenant sub-roles cover finer splits.
- **Q3 Is accumulated depreciation engine-only (no manual journals)?** **Recommended: yes**; deferred revenue and
  prepaid stay open to manual journals and the reconciliation shows any difference.
- **Q4 Depreciation conventions.** First month: full month / half month / actual days; disposal month likewise.
  **Recommended: actual days for both** (the daily rule the ledger already uses), a company default overridable per asset.
- **Q5 Changes in estimate** (life, salvage, credit): prospective re-spread over remaining periods, or a catch-up line
  now. **Recommended: prospective** (IFRS/ASPE change-in-estimate treatment); catch-down only when posted exceeds the
  new total.
- **Q6 A bill line of quantity 3 trucks.** One asset per line, or split. **Recommended: one per line in v1**, split
  operation later.
- **Q7 CCA in a non-CAD asset.** **Recommended: refuse CCA tracking until the accountant enters the CAD cost** (no FX
  conversion exists by ruling, 2026-11-24).
- **Q8 Grid.** Calendar months, or the GL-CLOSE-FX period table. **Recommended: calendar months now**, read through
  `ledger_period_ends` so GL-CLOSE-FX can swap it.
- **Q9 Revenue recognised by percent of costs incurred** (cost-to-cost) is out of v1. **Recommended: out**; milestone
  and progress-quantity events cover small and mid contractors; cost-to-cost needs job costing totals.

## 11. How tests prove it

**Oracles.** (1) An independent rational-arithmetic oracle in the test tree (`Fraction`-style, written separately from
Spread) checks every method over a generated grid of totals (1 cent to 10^12), dates (leap years, DST, month ends),
lives and rates: Σ = T, last-line remainder, monotone cumulative, no negative line. (2) Golden tables A-D in this note
are pinned verbatim. (3) In PostgreSQL, after every journey, the reconciliation read (invariant 5) must equal the GL
balance from `ledger_balances` and from raw lines. (4) The nightly verifier recomputes stored lines from inputs.

**Expected-red controls** (manifest `test/evidence/<packet>.expected-red.json`, silent-harm claims only):
- C1 Spread rounds per line instead of on the cumulative → golden A sums to 1,199.99/1,200.01.
- C2 last line not forced to the remainder → Σ ≠ T on equalPeriods(100.00, 3).
- C3 drop `ledger_schedule_postings` PK → two racing runs post line 1 twice.
- C4 posting function skips the run digest check → a line created after confirmation posts.
- C5 writer accepts a recognition entry dated on/before closed-through → posts into a closed month.
- C6 receivable split credits revenue for the whole line → deferred balance 0 while the schedule holds 1,196.72 (issue on 2027-01-15, golden A).
- C7 void allowed with posted lines → deferred revenue goes negative by the recognised amount.
- C8 schedule company not checked against source → company B's line creates a schedule in A.
- C9 accumulated depreciation posts past cost − salvage on DB.
- C10 disposal posts without the catch-up line → gain off by the missing month.
- C11 event occurrence appended twice → recognised 2 × the milestone.
- C12 CCA uses proceeds instead of lesser of cost and proceeds → UCC wrong in oracle D variant (proceeds 60,000).

## 12. Build packets (each about one day, one Opus lane)

| # | Packet | Contents | Migration | Depends on | Parallel with |
| --- | --- | --- | --- | --- | --- |
| 1 | SCHED-SPREAD-1 | Pure Spread (daily, equalPeriods, SL, DB+switch, event cumulative), period grid, rational oracle, golden A/B, C1-C2; assistant `previewSchedule` | none | — | everything |
| 2 | SCHED-CORE-1 | Schedule/line/posting tables, writer civil branch for recognition, `ledger_schedule_post`, create-by-hand operation (manual deferral or prepaid on an existing balance), held lines, C3, C5, C8 | yes (Critical) | 1 | 6-pure, 8 |
| 3 | SCHED-RUN-1 | Runs: confirm-through-day, worker, digest, resume, `ledger_schedule_due` for close, roll-forward + reconciliation reads, assistant `listDue`/`proposeRun`/`explainLine`, C4 | yes (Critical) | 2 | 8 |
| 4 | PREPAID-1 | Payable plan: prepaid line with cover period → schedule; void/credit rules; C7 (payable side) | yes (Critical) | 3; after ACCT-DOC S2 if it is running | 8 |
| 5 | DEFREV-1 | Receivable plan split (ADR-0093 slice 5), lift `unearnedSuppliedLine`, reverse-recognition + void, credit revision; `declareScheduleSource` Customize member + drafter; C6, C7 | yes (Critical) | 4 (same plan family); after ACCT-DOC S1 | 8 |
| 6 | ASSET-REGISTER-1 | Roles + starter v3, asset tables, register from bill line, opening assets, place in service (SL/DB schedule), register read, C9 | yes (Critical) | 3 (pure parts from 1 can start day 1) | 8 |
| 7 | ASSET-DISPOSE-1 | Dispose / write off, two-step resumable, proceeds via invoice role, oracle C, C10; capitalise addition (revision) | yes (Critical) | 6 | 8 |
| 8 | CCA-1 | CCA catalog (dated class data), pool years, additions/disposals from the register, recapture/terminal loss, short year, CCA schedule read, oracle D, C12 | yes (tax tables, not ledger) | 1; register fields from 6 for the joining step | 2-7 |
| 9 | REVREC-EVENTS-1 | Event release from WORKFLOW-3 occurrences and X31 progress, C11 | yes (Critical) | 5 | 8 |

**Critical path:** 1 → 2 → 3 → (4 → 5 → 9) and (3 → 6 → 7), the two branches serial with each other where they both
enter the writer (4, 5, 7 and 9 do; 6 enters it only through 3's existing post function, so 6 may run beside 4).
About seven lane-days on the critical path; CCA-1 runs beside it. With ACCT-DOC S1/S2 and GL-CLOSE-FX also in the
kernel, the orchestrator interleaves them; the week target holds only if 4 and 5 are folded into ACCT-DOC S2 and S1
when those have not started (recommended).

## 13. Test it yourself (after packet 3, then 5, then 7)

1. Books → Schedules → New: CAD 1,200.00, 2027-01-15 to 2028-01-15, deferred revenue → revenue. Preview shows golden
   table A. Create.
2. Post through 2027-03-31: three entries, 55.89, 92.05, 101.92; trial balance shows deferred revenue 950.14 Cr.
   Repeat the run: "Nothing due".
3. (After 5) issue an invoice for a 12-month plan; the issue entry credits deferred revenue; void refuses until
   "Reverse recognition".
4. (After 7) register a truck from a bill line, place in service, post 10 months, sell for 8,000.00: gain 777.77.
