# GL-CLOSE-FX · Close the books, keep books in more than one currency, plan, repeat and accrue

Design (cloud lane, 2026-12-11). Base `origin/packet/TRAIN-3` `c3910fd26` (migration top `0140_link_set_open_customer_links.sql`;
build mode, numbers below are provisional and renumbered at merge). No production code. Design read owed.
Inputs read: ADR-0093, `LEDGER-REPORTS-1.md` (S2), `X21-LEDGER-COST-OBJECT.md`, the Books code in
`packages/domain/src/bookkeeping/`, migrations 0071-0106, and the branches ACCOUNTING-STATUS-1 (`8e4da021c`),
ACCT-STATEMENTS-1 (`ca8ec856e`), ACCT-TAX-RETURN-1 (`7733d20bb`), ACCT-BANK-1-S1 (`cb829f663`), ACCT-DOC-POSTING-DESIGN
(`0b4f6f3ff`). ACCT-AP-AGING-1 was not readable as a branch and is not cited.

**Owner direction (2026-12-11, binding).** NetSuite level for small and mid businesses within about a week. Building
blocks, not features. AI capability first: AI may prepare any close step; a person confirms anything that posts.
Canada first (CAD home currency, GST/HST), built so other countries fit.

**One conflict, stated first (AGENTS §1).** ADR-0093 (Context, §9 table row "Currency") and the owner ruling of
2026-11-24 say "Currencies stay separate in v1, with no conversion … no rate, no gain or loss"; plan §2.3 lists
multi-currency as a launch exclusion. The 2026-12-11 direction asks for conversion, gains and losses and revaluation.
This note designs it, but **packets FX-1 onward cannot start until the owner signs D1** (an ADR-0093 amendment, a ruling
on money: STOP (a)). Close, budgets, recurring and reversing journals do not depend on D1 and can start now.

## 1. What exists today

| Fact | Where |
| --- | --- |
| Money is side + positive `bigint` minor units; one currency per entry; debits = credits per entry by a deferred trigger; ≥ 2 lines | `0071:160-187`, `ledger_entry_balanced` `0071:218-230`; ADR-0093 door 1 |
| Currencies are a pinned catalog CAD/EUR/USD with ISO minor units; no rate, no home currency, no home amount anywhere | `platform.ledger_currencies` `0071:23-29` |
| Role `currency_clearing` (asset, either sign) and `rounding_difference`, `retained_earnings`, `accrued_liability`, `prepaid_expense`, `deferred_revenue` exist; no exchange gain/loss role | `ledger_core_roles` `0071:33-70` |
| The books lock is one `closed_through` civil date per company, lock position 3, read FOR SHARE by every writer; `fiscal_year_start_month` is reporting data, never the lock | `ledger_companies` `0071:73-85`; lock order `0071:12-21` |
| `ledger_set_closed_through` takes only the company row FOR UPDATE and **has no caller**: no Close, no Reopen, no reason, no audit, no checks | `0071:272-281`; ACCOUNTING-STATUS design read §1, amendments 10-11 |
| The one writer refuses `ledger.closedBooks`, `ledger.booksNotStarted`, `ledger.beforeBooksStart`, and a second entry in one transaction (`ledger.oneEntryPerTransaction`, R4) | `ledger_write_entry` latest `0103:21-120` (`:36-38`, `:72-74`) |
| Mirror reversal exists only for kind `posting` (open-item void): `original_entry` flips sides and copies cost-object sets | `0103:39-50` |
| Entry kinds are `posting, recognition, repost, reclass, opening, manual`; `recognition` is reserved, unused | `0071:122` |
| Balance projection per (company, account, currency, month), checked in the writer's transaction | `ledger_balances` `0071:189-205`, check `0071:398-413` |
| Manual/opening journal: a staged draft (kind, currency, date, memo; lines number, account code, side, amount) → Ready → Post, confirmation-class | `packages/domain/src/bookkeeping/draft.ts:1-77`; engine `packages/canonical-model/src/ledger-document-posting.ts`; apply `0102:361` |
| Books operations (books start, put account, chart setup) are `humanRequired`, one attested grant each | `packages/domain/src/bookkeeping/definition.ts:96-127`; `0074:243-460` |
| Trial balance and GL detail; prior years' earnings computed on read (no closing entry) | `bookkeeping/reports.ts`; `0106:140-145` |
| P&L and balance sheet with computed `priorEarnings`/`currentEarnings`, per currency | ACCT-STATEMENTS-1 `0138_ledger_statements.sql:82-89` (branch) |
| GST/HST/PST return figures per currency and registration, tie-out to `tax_payable`/`tax_recoverable` | ACCT-TAX-RETURN-1 `0138_ledger_tax_return.sql:43-189` (branch) |
| Bank accounts carry **one currency each**, bound to a `cash` account; statement import and match; no journal writes | ACCT-BANK-1-S1 `0138_bank_statements.sql:15-27,221` (branch) |
| Stock lock is separate: `inventory_period_lock` with Close/Reopen Tasks per company | `0015:169-196`; `packages/domain/src/inventory/period-lock-workspace.ts`; ruling 2026-12-11 (ACCOUNTING-STATUS design read :130-131): keep separate, "Books closed through" / "Stock closed through" |
| Date-triggered work exists: a workflow fires on a stored date field moved by an offset, once per registration | `0097_scheduled_field_registrations.sql`; `packages/canonical-model/src/workflow-schedule.ts` |
| Spread arithmetic is ruled: floor(total × elapsed / total days) in BigInt, last period takes the remainder | ADR-0093 §4 (money) |
| Budgets, recurring templates, scheduled reversals, accrual proposals, exchange rates, revaluation: **none** on any branch | all five branches searched |

## 2. The engine, in one paragraph

Everything that posts still goes through the **one writer** under the **one lock order**. This note adds no second
writer. It adds: (a) a home amount beside every line amount and a rate on every entry, checked balanced in both units
by the same deferred trigger; (b) a books-close command pair that moves `closed_through` with checks, a reason and an
audit row; (c) four producers that **prepare drafts or obligations** (recurring, reversal, revaluation, accrual) and
reach the writer only through a confirmed operation or an obligation a person already confirmed; (d) two read-only
blocks (close checklist, plan vs actual). AI prepares through the same producers; the gateway's `humanRequired`
(`packages/runtime/src/semantic-operation-gateway.ts:814,1345`) keeps the confirm with a person.

## 3. Generic blocks exposed

Each is named for what it does, not for accounting; the first users are Books, the second users are listed.

| Block | Most general form | Books use | Other users |
| --- | --- | --- | --- |
| **Dual-unit amount** | A fact stores an amount in its own unit and in the owner's reporting unit, with the frozen factor and its source | line amount + home amount, entry rate | a USD purchase order's CAD value; a foreign supplier price list |
| **Dated rate table** | Append-only dated factors between two units, each with a source and recorder; lookup = latest on or before a date | exchange rates (Bank of Canada) | unit-of-measure price factors, carbon factors |
| **Boundary lock with reason** | An owner moves an effective-date boundary forward (close) or back (reopen, reason required) under the lock its writers take; every move is an audit row | books closed through | stock closed through (already), payroll period, billing cycle |
| **Readiness checklist** | A command shows declared checks (each owned by an engine, computed under a snapshot) plus person-added items; it refuses until all pass or the exact exception set is acknowledged | close checklist | onboarding go-live, release activation, tax filing |
| **Repeating draft** | A template + a recurrence yields one draft per occurrence, keyed (template, occurrence date), never two | recurring journal | recurring bill, recurring invoice, maintenance work order |
| **Scheduled counter-entry** | A confirmed fact names a later date on which its exact mirror is written once | reversing journal, accrual, revaluation reversal | reservation expiry, deposit release |
| **Spread schedule** | An amount spread over N periods by the ruled floor/remainder rule, one posting per period | prepaid and deferred amortization | depreciation (later), subscription revenue (ADR-0093 slice 5) |
| **Plan vs actual** | Dated planned amounts keyed by (measure, dimension, month) compared with an actual source at the same grain | budget vs actual | sales targets, project budget vs job cost (X21 cost object) |

## 4. Data model and migrations

All tables are `platform.*`, tenant/environment/company keyed, RLS forced, no runtime grants, read and written only by
SECURITY DEFINER functions (`0071` header pattern). "M-n" = provisional migration in packet order.

**M-CLOSE (packet CLOSE-1).** `ledger_close_events` (append-only, `ledger_append_only` trigger): event_id, company,
action `close|reopen`, prior_through, new_through, reason (required for reopen, ≤ 500 chars), snapshot_counter
(`ledger_entry_counters.last_number` at decision), exceptions_digest (sha256 of the acknowledged exception set, null if
none), principal, operation_receipt_id, recorded_at. Definers `platform.ledger_apply_close` / `ledger_apply_reopen` on
the books-start pattern (`0074:428`), each calling the existing setter under the same row lock. `ledger_write_entry`
is **not edited** (ACCOUNTING-STATUS amendment 11). Year close: `ledger_fiscal_years` (company, fiscal_year_start,
state `open|closed`, closed_event_id) — a fiscal year is closed when `closed_through` ≥ its last day and the person
confirmed "Close year"; reopening a day inside it flips it back to open with the same event.

**M-FX-CORE (packet FX-1).**
- `ledger_companies.home_currency text NOT NULL DEFAULT 'CAD' REFERENCES ledger_currencies`; fixed once an entry exists
  (refusal `ledger.homeCurrencyFixed`, same shape as books start `0074:156-166`).
- `ledger_exchange_rates` (append-only): company (or NULL = tenant-wide), from_currency, to_currency (= home),
  rate_date (civil), rate `numeric(24,12)` > 0, source `bankOfCanada|manual|import|<connector id>`, source_ref text,
  recorded_by principal, recorded_at; unique (scope, from, to, rate_date, source). Lookup
  `ledger_rate_on(company, from, day, source)` = the row with the greatest rate_date ≤ day (Bank of Canada publishes
  business days only); none → `ledger.rateMissing`. A correction is a new row with a later recorded_at; the newest
  recorded row for a (date, source) wins **only for documents not yet frozen**.
- `ledger_entries` + `home_currency`, `rate numeric(24,12) NOT NULL` (1 when currency = home), `rate_source`, `rate_date`.
- `ledger_lines` + `home_amount bigint NOT NULL CHECK (home_amount >= 0)`; `ledger_lines_amount_positive` becomes
  `amount >= 0 AND (amount > 0 OR line_kind = 'homeOnly')`; + `line_kind text NOT NULL DEFAULT 'ordinary'`
  (`ordinary|homeOnly`). A home-only line (transaction amount 0) exists only on kinds `exchange`, `revaluation` and on
  the one rounding line.
- `ledger_balances` + `home_debit_total`, `home_credit_total`. Readers `ledger_read_balances` / report pages return both.
- Entry kinds + `exchange` (realised), `revaluation`, `reversal`.
- Core roles (door 2, additive; D3): `northstar.ledger:role.exchange_realised` and `role.exchange_unrealised`, class
  `expense`, normal `either` (gains are credits), like `rounding_difference`.
- Pre-tenant (ADR-0066): adding NOT NULL columns to append-only tables with rows in dev is a lineage re-baseline, not a
  transition element.

**M-ACCOUNT-CCY (packet FX-2).** `ledger_accounts.currency_code` nullable: NULL = any currency; set = only that
currency may post (`ledger.accountCurrency`). A bank account's cash account is set to the bank account's currency
(ACCT-BANK-1-S1 already stores one per bank account). `revalue boolean` derived from role class: asset/liability
monetary roles (cash, receivable, payable, customer/supplier credit and deposits, loan, other current) revalue;
inventory, fixed, prepaid, deferred revenue, equity do not (D4).

**M-REVERSE (packet REVERSE-1).** `ledger_scheduled_reversals`: company, original_entry_id, reverse_on (civil),
state `due|posted|held`, held_reason, reversal_entry_id; unique (company, original_entry_id). Draft header gains
`reverseOn` (optional calendar date > date). The writer's `original_entry` path widens from kind `posting` to kind
`reversal` (mirror of any kind except `opening`); the mirror copies `amount` **and** `home_amount` and the original
rate — never today's rate.

**M-RECUR (packet RECUR-1).** `ledger_recurring_templates` (template header + lines as JSON, currency, recurrence
`monthly|quarterly|yearly`, day-of-month or last-day, start, end or count, state `active|paused|ended`, revision) and
`ledger_recurring_occurrences` (template_id, occurrence_date, draft_record_id) **unique (template_id,
occurrence_date)**. The generator writes a Books manual draft in **Ready** through the existing draft path; it never
calls the writer.

**M-BUDGET (packet BUDGET-1).** Budget is a Books entity (declared like the manual draft, so storage, list, import and
Customize come free): header (name, fiscal year, scenario, state `draft|approved|superseded`), lines (account code,
optional cost object (X21 member), month, amount in home currency as exact decimal → minor units). Approved budgets are
frozen (header guard as `draft.ts:11-14`); a revision is a copy. Plan vs actual reads `ledger_balances.home_*` by month
and `ledger_read_cost_object_pl` (`0102:669`) for the cost-object grain.

**M-REVALUE (packet FX-4).** `ledger_revaluation_runs`: company, as_of (period end), currency, rate row id, state
`prepared|posted|reversed`, entry_id, reversal obligation id; unique (company, as_of, currency).

**M-ACCRUE (packet ACCRUE-1).** `ledger_spread_schedules`: source entry, account pair, total minor units, start month,
periods, posted_through; postings are kind `recognition` (already reserved) keyed (schedule, month). Accrual
**proposals** are not stored as journal facts: they are Ready drafts with `reverseOn` = first day of next period and
provenance `{ proposer: 'agent'|'rule', evidence: [...] }`.

## 5. Multi-currency mechanics (the cent rules)

- **Rate freezing.** A document freezes its rate when it is posted (manual draft at Ready, open item at issue), from
  the rate table as of its accounting date and the company's default source (D2), or a person-typed rate (source
  `manual`). The frozen rate is stored on the entry and never recomputed. Tax: CRA accepts the Bank of Canada rate of
  the day tax becomes payable (ETA s.159) — the tax component's home amount is the frozen-rate conversion of its
  component amount, so the GST34 figures (ACCT-TAX-RETURN-1) sum `home_amount`.
- **Conversion.** `home_amount = round_half_even(amount × rate × 10^(home_exp − ccy_exp))` per line, exact numeric in
  SQL, BigInt in the TS oracle. The entry's home debits and credits may then differ by the accumulated rounding; the
  writer adds **one home-only line** to `rounding_difference` for the residue, and refuses if
  |residue| > ⌈lines/2⌉ minor units (`ledger.roundingResidue`) — a bigger gap means a caller supplied home amounts.
  Callers never pass home amounts for ordinary lines; the writer computes them (D5).
- **Realised gain/loss.** When a foreign open item is settled (apply of a payment or credit, or a payment issue that
  clears it), the subledger computes the item's carried home value (sum of its posted home amounts) and the
  settlement's home value at the settlement's frozen rate; the difference posts as one kind-`exchange` entry in the
  item's currency: a home-only line on the control account (Dr or Cr) against `exchange_realised`. This amends
  ADR-0093's "pure allocation emits no journal entry" for foreign items only (part of D1). One entry → one transaction
  (R4 holds).
- **Unrealised gain/loss (revaluation).** At a period end the run reads, per revaluing account and foreign currency,
  the currency balance B and the home balance H through as_of, takes rate r on as_of, and posts per currency one
  kind-`revaluation` entry with home-only lines `round(B × r) − H` against `exchange_unrealised`, plus a scheduled
  reversal on as_of + 1 day (D6). AR/AP revalue per account total, not per item (the aging keeps item home values;
  the reversal restores them).
- **Bank accounts.** A bank account has one currency (already on BANK-1-S1); its cash account is currency-restricted
  (FX-2). A USD bank statement matches USD lines on transaction amount; the home value is shown, never matched.
- **Reports.** Trial balance, P&L, balance sheet, GL detail gain a `unit` of `home` (default) or a named transaction
  currency. Home-unit statements sum `home_*`; prior and current earnings are computed in home. ACCT-STATEMENTS-1's
  `unit` parameter (`0138:19`) is the seam.

## 6. Close mechanics

- **Close** (confirmation-class, permission `bookkeeping_close`): review shows prior and proposed date, the checklist,
  counts and the exception set; confirm checks, under the company row FOR UPDATE with the snapshot taken after the lock
  (LEDGER-REPORTS-1 S2): expectedPrior equals stored; date > prior; date ≥ books start − 1; date < company today
  (`ledger_business_day`); posted-through coverage complete through the date (unknown blocks; never acknowledgeable);
  no held items dated ≤ date, no due reversal/recurring/revaluation obligation ≤ date, projection = lines, AR/AP control
  = subledger — unless the person acknowledged the **exact** exception digest. Then setter, read-back, audit row.
- **Reopen** (separate permission `bookkeeping_reopen`): date < prior, reason required, audited; entries untouched;
  held items whose date is now open become retryable. Reopening into a closed fiscal year reopens the year.
- **Checklist** = the readiness block. Declared checks (each a SQL read owned by its engine; each registers itself, so
  FX-4 adds "Revaluation run for <ccy>" without editing close): coverage, held, bank reconciled through (BANK-1 s2),
  recurring generated, reversals posted, revaluation run, accrual proposals reviewed, tax return figures tie out
  (TAX-RETURN-1), stock closed through (shown, not required: separate lock). Person items: free text, tick, note,
  per period. Checks are recomputed at confirm; a ticked person item is evidence, never a waiver of a declared check.
- **Year end (D7).** Retained earnings roll is **computed**, as today (`0106:142`, statements `0138:82-89`): the year
  closes when the books close through its last day and the person confirms "Close year"; the computed prior-years'
  earnings are then provably fixed because nothing posts into a closed date. A posted closing entry (countries that
  require one) is a later country-pack option, kind `reclass`, one entry per currency in one job, never in v1.
- **AI.** The agent may run every check, prepare revaluation, accrual and recurring drafts, write the person items and
  draft the reopen reason. It cannot confirm Close, Reopen, a post, a rate it fetched (D2) or a budget approval.

## 7. Invariants (to the cent)

| # | Invariant | Held by |
| --- | --- | --- |
| I1 | Per entry Σ debit `amount` = Σ credit `amount` (transaction currency), ≥ 2 lines | existing deferred trigger |
| I2 | Per entry Σ debit `home_amount` = Σ credit `home_amount` | same trigger, extended (FX-1) |
| I3 | Entry currency = home ⇒ rate = 1 and every line `home_amount = amount` | CHECK + trigger |
| I4 | Ordinary line: `home_amount = round_half_even(amount × rate)`; at most one home-only rounding line, |residue| ≤ ⌈n/2⌉ | writer + trigger recompute |
| I5 | Home-only lines only on kinds `exchange`, `revaluation`, rounding; `amount = 0` nowhere else | CHECK + trigger |
| I6 | No entry has accounting date ≤ `closed_through` (every route, every kind including reversal and revaluation) | existing writer refusal; route-table test |
| I7 | `closed_through` moves only through Close (strictly up) and Reopen (strictly down, reason); every move = one audit row | definers; setter revoked from all but them |
| I8 | Balances home totals = Σ lines home per (account, currency, month) | writer check (extended) + nightly reconcile |
| I9 | A reversal mirrors amount **and** home amount of the original exactly; at most one per original | unique + mirror path |
| I10 | One draft per (template, occurrence date); one revaluation per (company, as_of, currency) | unique keys |
| I11 | After revaluation at r: home balance of each revalued account and currency = round(B × r) | run read-back |
| I12 | Home trial balance debits = credits; balance sheet assets = liabilities + equity + computed earnings (home) | statement oracle |
| I13 | Plan vs actual actual = Σ home balances for the same accounts and months; budgets never enter the journal | oracle; no grant from budget to writer |

## 8. Refusals (named, each with one red test)

`ledger.closedBooks` (existing) · `ledger.closeNotForward` · `ledger.reopenNotBack` · `ledger.reopenReasonRequired` ·
`ledger.closeFuture` · `ledger.closeBeforeBooksStart` · `ledger.closePriorChanged` · `ledger.closeCoverageUnknown` ·
`ledger.closeExceptionsChanged` · `ledger.homeCurrencyFixed` · `ledger.rateMissing` · `ledger.rateInvalid` ·
`ledger.homeUnbalanced` · `ledger.roundingResidue` · `ledger.homeOnlyRefused` · `ledger.accountCurrency` ·
`ledger.reversalExists` · `ledger.reversalOfOpening` · `ledger.reverseOnNotAfter` · `ledger.recurringOccurrenceExists`
· `ledger.revaluationExists` · `ledger.budgetFrozen` · `ledger.oneEntryPerTransaction` (existing, still holds).

## 9. How tests prove it

- **Oracles.** (1) A TS BigInt FX oracle (`test/unit/ledger-fx-oracle.test.ts`) recomputes every line's home amount,
  the rounding residue and realised/unrealised amounts from the rate table independently of SQL; PostgreSQL tests
  compare stored rows to it byte for byte. Worked case: USD 100.00 invoice at 1.3500 (CAD 135.00), paid at 1.4000
  (CAD 140.00) → realised gain CAD 5.00; a second USD 100.00 open at month end at 1.3800 → unrealised CAD 3.00, reversed
  next day. (2) A home trial-balance oracle sums raw `ledger_lines.home_amount` outside the projection. (3) A close
  route table drives every entry route (manual, opening, open-item issue/void, reversal, recurring post, revaluation,
  exchange) at the closed date. (4) A Bank-of-Canada fixture (no network in CI) with a weekend gap proves lookup.
- **Expected-red controls** (`test/evidence/GL-*.expected-red.json`, silent-harm claims only):

| Break one thing | Must turn red |
| --- | --- |
| Drop the home-balance half of the trigger | an entry with home debits 135.00 / credits 134.99 commits |
| Convert with today's rate in the reversal mirror | reversal of a 1.35 entry posted when the table says 1.40 changes CAD |
| Remove the rounding residue bound | a caller-supplied home amount off by 1.00 commits |
| Let close skip the coverage check under lock | a held October item committed while close waits; close must refuse |
| Let reopen omit the audit row | reopen succeeds with no `ledger_close_events` row |
| Drop the occurrence unique key | two concurrent generator runs make two Ready drafts for one month |
| Revalue with the transaction-date rate | unrealised CAD 3.00 becomes 0.00 |
| Read transaction amounts in home-unit P&L | a USD sale shows as CAD 100.00 instead of 135.00 |
| Budget vs actual reads only home-currency rows | a USD expense is missing from actual |

## 10. Build packets (≈ one day each, one Opus lane)

Shared serialization: `ledger_write_entry` (posting kernel: one packet at a time), `open_item_post` (Critical), Books
`definition.ts` operation list (one import line per packet; trivially merged, renumbered rungs at merge). Each packet
owns a new file for its declarations (`bookkeeping/close.ts`, `rates.ts`, `recurring.ts`, `budget.ts`, …).

| Packet | Scope | Critical | Depends | Files it owns |
| --- | --- | --- | --- | --- |
| **CLOSE-1** (= ACCT-CLOSE-1 slice 3) | Close/Reopen ops, permissions, audit table, all checks of §6 except registered checks, fiscal-year close; Tasks beside "Stock closed through" | yes (migration) | none | `bookkeeping/close.ts`, workspace Task, M-CLOSE, `test/postgres/ledger-close.test.ts` |
| **FX-1** | Home currency, rate table + lookup, entry rate, line home amount, home balances, trigger I2-I5, writer computes home, readers + home unit on TB/GL | yes (writer) | **D1** | M-FX-CORE, writer, `ledger-report-read-model.ts`, FX oracle |
| **RECUR-1** | Repeating-draft block: templates, recurrence, generator (worker) → Ready drafts; AI can draft a template | yes (migration) | none | `bookkeeping/recurring.ts`, M-RECUR, worker job |
| **CLOSE-2** | Readiness checklist block: registered checks, person items, AI "Prepare close" (runs checks, drafts reason/items) | no | CLOSE-1 | `bookkeeping/close-checklist.ts`, checklist read |
| **REVERSE-1** | Scheduled counter-entry: `reverseOn` on drafts, obligation table, worker posts mirror (amount+home), hold on closed | yes (writer) | FX-1 (writer serial) | `draft.ts`, M-REVERSE, writer mirror path |
| **FX-2** | Rate operations (manual rate, Bank of Canada import as AI-prepared rows a person confirms), default source, account currency restriction incl. bank cash accounts | yes (migration) | FX-1 | `bookkeeping/rates.ts`, M-ACCOUNT-CCY, rate connector fixture |
| **BUDGET-1** | Plan-vs-actual block: budget entity, approve/revise, import, BvA by account and cost object, AI draft from prior-year actuals | no | FX-1 (home reader) | `bookkeeping/budget.ts`, BvA read model |
| **FX-3** | Foreign documents: manual draft rate freeze, open-item issue rate freeze, tax home amounts, realised `exchange` entry on settlement | yes (`open_item_post`, writer) | FX-2, REVERSE-1 (`draft.ts`), ACCT-DOC-POSTING S1/S2 if landed first (serial on `open_item_post`) | open-item migration, `draft.ts` |
| **ACCRUE-1** | Spread schedule (prepaid/deferred, kind `recognition`), accrual proposals (received-not-billed, unbilled time, expected recurring bills) as Ready reversing drafts | yes (migration) | REVERSE-1 | `bookkeeping/accrual.ts`, M-ACCRUE |
| **FX-4** | Revaluation run per currency, reversal next day, registers its close check, home-unit P&L/BS (statements seam) | yes (writer path) | FX-3, REVERSE-1, CLOSE-2, ACCT-STATEMENTS-1 | M-REVALUE, `bookkeeping/revaluation.ts` |

**Waves (parallel within a wave, no shared file except the one import line):**
W1 CLOSE-1 ‖ FX-1 ‖ RECUR-1 · W2 CLOSE-2 ‖ REVERSE-1 ‖ FX-2 ‖ BUDGET-1 · W3 FX-3 ‖ ACCRUE-1 · W4 FX-4.
Ten lane-days, four to five calendar days. If D1 is refused: CLOSE-1, RECUR-1, CLOSE-2, REVERSE-1 (then no FX
dependency), BUDGET-1 (home = the one currency) and ACCRUE-1 still ship; FX-1..4 drop.

## 11. Owner decisions

| # | Decision | Options | Recommended |
| --- | --- | --- | --- |
| D1 | Amend ADR-0093 to admit conversion (home amount on every line, rate per entry, realised/unrealised gain and loss); one-way door on money | A amend now (pre-tenant, re-baseline is free); B keep currencies separate | **A**, before the first tenant: after it, adding home amounts means rewriting every entry |
| D2 | Rate source and who confirms rates | A Bank of Canada daily as default, fetched by the agent, rows confirmed by a person in batch; B auto-accept the feed; C manual only | **A**; per-document override with source `manual`; other countries name their central bank as a source id |
| D3 | Gain/loss roles (door 2, additive) | A two roles `exchange_realised`, `exchange_unrealised` (expense, either); B one `exchange_gain_loss` | **A**: accountants and NetSuite keep them apart |
| D4 | Which accounts revalue | A derived from role (monetary roles); B per-account flag | **A** with a per-account opt-out later |
| D5 | Rounding of home amounts | A per line half-even, residue to `rounding_difference` on one home-only line; B residue into the largest line | **A**: auditable, bounded, never hides a caller error |
| D6 | Unrealised method | A revalue at period end, auto-reverse next day; B cumulative adjustment without reversal | **A** (NetSuite and QBO behave so; realised stays measured against the original rate) |
| D7 | Year-end retained earnings | A computed (as today) + "Close year" confirmation; B posted closing entry | **A** for Canada; B later as a country-pack option |
| D8 | Lock shape | A one closed-through date per company (reopen March reopens April); B independent lock per period; C per-subledger soft locks (AR/AP) | **A** now (already the kernel's lock); C later if asked |
| D9 | Do reversals and recurring entries post without a fresh confirm | A reversal posts automatically on its date (the person confirmed it with the original); recurring lands as Ready drafts for one batch confirm; B both need a confirm per occurrence; C standing approval on a template | **A** |
| D10 | Budget grain | A account × month (+ optional cost object), home currency; B any dimension | **A** |
| D11 | Close acknowledgement | A the exact exception set, digest-bound, fresh review on any change; unknown coverage never acknowledgeable | **A** (LEDGER-REPORTS-1 Q3) |
| D12 | Books lock and stock lock | keep separate (orchestrator ruling 2026-12-11) or merge | **separate**, side by side, matching wording |
