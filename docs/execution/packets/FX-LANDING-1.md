# FX-LANDING-1 — land company home currency and home amounts on every ledger line; settlement gain/loss stops at a ruling

Status: STOP (two rulings needed: ME-1a hides "Set books start" from a signed-in owner without journal_read, and realized gain/loss needs a ledger role ADR-0093 has not ratified; the writer re-cut is built and its gates are green in lane)
CI tier: pending full (rides the orchestrator batch)
Merge: only after owner approves the rulings below
Critical paths: `db/migrations/0184_ledger_home_currency.sql` (ME-1a's 0141), `db/migrations/0185_ledger_home_amounts.sql` (FX-1's 0143, re-cut; replaces `ledger_write_entry`, `ledger_entry_balanced`). Branch `packet/FX-LANDING-1` from `3071170a5` (batch-240). Merged (never rebased): `packet/ME-1a` 1fdc61f2 (round 4), `packet/FX-1` 372fc6d2, `packet/FOREIGN-CURRENCY-1` ef2b1a84. Both migrations take the next free numbers here; nine other open lanes also hold 0184, so they renumber at the batch.

## What exists, what is missing, what this slice builds (start)
- Before: the dated rate table (0142) and the pure settlement arithmetic (`fx-settlement.ts`, held branch); company home currency (ME-1a) and home amounts (FX-1) built but held, cut on an old writer (0103).
- Built here, step 1: ME-1a merged; migration renumbered 0141 -> 0184; app release, the X9 pin and the two booking-slot digests regenerated (the company page gained the home-currency fact).
- Step 2: FX-1 re-cut on the live writer (0155 = OO-1 on REVERSE-1, ME-3a, INV-BOOKS-RECEIVE's shared digest). Writer order ME-3a -> ACCT-DOC-CORE -> REVERSE-1 -> FX-1 is satisfied (ME-3b is not on the base and no other writer is). Every FX-1 hunk is marked; `ledger-writer-patch` rebuilds 0155 byte for byte. Kind constraints are the union with REVERSE-1 (`reversal` kept). No posting guarantee changed.
- Step 3: FOREIGN-CURRENCY-1 merged. A foreign invoice or bill posts at its document-date rate through the writer as it is (the open-item issue is dated by its document). Ruling 5 applied: a foreign entry with a tax line refuses `ledger.foreignTaxRefused`.
- Step 3, gain/loss on settlement: STOP (see "Why STOP"). Step 4 (FX-2, owner rate entry): not built, on purpose (see ruling 2). Step 5: ADR-0093 D1 amendment written as PROPOSED.

## Why STOP (plain)
0. Landing ME-1a breaks the signed-in owner's books start on the base. ME-1a (its confirm ruling) withholds the "Set books start" Task when the reader cannot read the stored home currency, and that read needs `journal_read`. No published role carries `journal_read`, so a signed-in owner or bookkeeper no longer sees the Task: `staff-books-start` (0/2) and `staff-receipt-payable` (0/1) go red here. Fixing it means changing ME-1a's withholding test or the staff tests, and this lane may weaken neither. Ruling 7 below.
1. No role exists to post an exchange gain or loss to. ADR-0093 §3 (door 2, permanent role names) has `rounding_difference` and `currency_clearing` but no exchange gain/loss role, and design D3 wants "realized" and "unrealized" kept apart with the accountant saying where they show on the profit and loss. Adding one is choosing an unratified ledger role, which this wave forbids.
2. Today an application (paying an invoice) writes no journal entry, and the writer allows one entry per transaction. A payment issued and applied in one step already writes its issue entry, so the gain/loss entry cannot be added there without changing that guarantee.
3. Owner rate entry alone would let a foreign invoice and a foreign payment post at different rates and be matched with no gain/loss entry: the receivable or payable account would keep a home-currency remainder nobody explained. So rate entry ships with settlement, not before.

## Claims
1. Every entry carries its company's home currency, rate (1 at home), source, rate date and rate row; every line a home amount; balances home totals (FX-1 claims 1-9, unchanged by the re-cut).
2. A foreign entry converts only at an owner-entered rate (`dated_factors`, source `owner`) into a home currency the owner chose; missing, stale, provisional or owed refuse; never 1.
3. Every mirror (open-item void, carry-in void, scheduled reversal) copies the original's rate, home amounts and rounding line (new: the scheduled reversal, amendment 14).
4. The stored inputs digest is `ledger_entry_digest` for every entry, so stock-books and bill-clearing claims still match their entries.
5. A foreign entry with a `tax_payable` or `tax_recoverable` line is refused; a home-currency one posts.

## Rulings for the owner (recommended first; rejected second)
1. Settlement gains and losses: wait for the accountant to name the gain/loss account role(s) (one for realized, one later for revaluation), then post the difference when a payment is applied, as a separate entry. Rejected: inventing a role now, or putting the difference in the rounding account.
2. Entering exchange rates: ship the owner's "enter a rate" action together with settlement gain/loss, so foreign invoices can be both posted and paid correctly. Rejected: ship rate entry now with paying foreign invoices refused, which lets owners post bills they cannot settle.
3. Where rates come from: only rates the owner types in (source `owner`). Rejected: a fixed "Bank of Canada" source nobody can fill yet (FX-1 as built); a feed can be added later.
4. Fingerprint of an entry: keep one fingerprint formula for every entry, and keep the rate in its own stored fields. Rejected: mixing the rate into foreign entries' fingerprint (FX-1 as built), which would stop stock and bill checks from matching foreign entries.
5. Tax on foreign documents: refused until the accountant says which rate GST/HST converts at (FOREIGN-CURRENCY-1 ruling 5). Rejected: converting tax at the document rate.
6. FOREIGN-CURRENCY-1 rulings 1-4, 6, 7 apply as recommended there (land rather than rebuild; half-to-even rounding; payments release a share of what is still carried; owner picks the gain/loss account; a payment worth zero after conversion is refused; rates older than 5 days refused).
7. Who sees the company's home currency: anyone who may set books start sees it (it is the default the form starts at), and the Task is withheld only once frozen. Rejected: ME-1a as held (only `journal_read` holders see it, and the Task is hidden from everyone else), which hides books start from every signed-in owner today.

## Controls (`--run`, each MUTATION_RED for its stated reason and restored)
- New, test/evidence/FX-LANDING-1.expected-red.json: fxl-home-amount-missing (home amount missing on a posted line; 10 killed), fxl-foreign-tax-refused (a taxed foreign document accepted; 1), fxl-reversal-mirror-rate (a reversal re-converts; 1).
- "Gain/loss posted to an undesignated account": nothing posts gain/loss in this slice (STOP), so no writer control exists; FOREIGN-CURRENCY-1's six controls on the arithmetic red (fc1-*).
- FX-1 (28) and ME-1a (19): see Gates. Re-anchored: fx1-home-digest-unchanged (ruling 4), fx1-rate-refusal-propagates and fx1-mirror-copies-rate (owner source), fx1-caller-home-refused (key list gained `dimensions`), fx1-writer-patch-marked (test renamed), x21-mirror (past its `was` line). 46 base controls re-pointed from 0155/0154 to 0185 (live-target 13/13).

## Gates (in lane, Node 22, sandbox PostgreSQL 16)
- typecheck green; eslint and prettier on touched files green; `regen-shared --check` current; check-expected-red validate OK (3934 entries, 339 manifests).
- Architecture: expected-red-live-target 13/13, ledger-writer-patch 1/1, ledger-journal-core 4/4; repository-hygiene 12/13 (subtest 9 needs `docker ps`, sandbox only, as FX-RATES and FOREIGN-CURRENCY-1 recorded).
- Unit: fx-settlement 18, ledger-fx-oracle 5, ledger-report 4, inventory-definition 15, booking-slot-ui 16.
- Controls `--run`: FX-LANDING-1 3/3, FX-1 28/28, ME-1a 19/19, FOREIGN-CURRENCY-1 6/6, the 47 re-pointed or re-anchored writer controls 46/47. ledger-close-lock fails for a different reason on this branch AND on the untouched base `3071170a5` (checked): not caused here, not changed. Four ME-1a/FX-1 controls now also red FX-1's or ME-1a round 3's newer subtests; declared.
- PostgreSQL, green: ledger-home-amounts 23, ledger-home-currency 10, ledger-books-by-hand 59, ledger-report-reads 11, ledger-journal-core 41, ledger-document-post 23, ledger-close 23, ledger-dimensions 13, ledger-cost-objects 8, ledger-posting-coverage 18, delegated-ledger 3, dated-factors 12, migrations 10, open-items 18, open-item-posting 9, open-item-issue-apply 36, open-item-carry-in 11 (+ customize 1, install 1), open-item-issue-confirmation 3, open-item-payable-posting 8, open-item-taxed-posting 10, open-item-accounts 10, open-item-role-kept 1, customer-credit 3, document-tax 14, document-tax-issue 14, document-stock-issue 13, -return 10, -valued 2, stock-books-receive 23, stock-ledger-gates 7, stock-accounting-rails 18, bill-clearing-history 3, -reconciliation 1, -relief 1, bill-receipt-balance 1, -retirement 1, billing-supply-posting 3, -tax 5, billing-binding-possession 15, billing-drafts 8, rental-invoice-journey 5, hosted-card-collection 1, workflow-engine-transition 7, inventory-reconciliation 26, -shipments 6, inventory-stock-counts 12, customer-statements 11, dispatch-exact-set-serving 2, docgen-bill 19, builder-payable 1, builder-line-billing 4, staff-supplier-settlement 1, staff-guided-refund-review 2, staff-refund-publication 1, staff-stored-charge 2, business-calendar 22, customer-link-decisions 30 and smaller.
- PostgreSQL, RED (ruling 7): staff-books-start 0/2, staff-receipt-payable 0/1 (the books-start form is not rendered for a reader without `journal_read`).
- Schema: db/schema.snapshot.json regenerated (check-schema PASS, 185 migrations); fresh-tenant full-replay regenerated, identical.

## Test it yourself
```bash
mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-home-amounts.test.ts   # 23 pass
node --import tsx --test test/architecture/ledger-writer-patch.test.ts                        # 1 pass
PATH=/tmp/fakebin:$PATH bash scripts/check-expected-red.sh --run fxl-foreign-tax-refused       # MUTATION_RED, restored
```
Expected: with an owner-chosen CAD home and an owner rate of 1.35, a USD 100.00 entry stores CAD 135.00 and the rate row's ID; a USD journal at 1.35 reversed on a 1.40 day restores exactly the same CAD; a USD entry with a tax line is refused `ledger.foreignTaxRefused`, the same entry in CAD posts.

## Decisions (one line each)
- Fixture-only test edits: eleven PostgreSQL files insert raw companies, entries, lines or balances; each now also stores the home values FX-1 stores (CAD, rate 1, home = amount). No assertion changed; open-item-issue-apply's USD source now posts under an owner CAD with a USD rate so its currency-mismatch refusal is still the one reached.
- `ledger-dimensions` replays the old X21 writer for a digest comparison; the replay now fills the home columns at rate 1 (what is compared is unchanged).
- Not done from the FX-1 confirm tidy list: item 10 (make fx1-home-zero-storage red on a commit) and 11 (message wording). Items 13, 14 done.

## Follow-ups (one line each)
- ME-1a-OWNER-READ (ruling 7): the company's home currency read and the books-start Task follow the books-start permission; re-green staff-books-start and staff-receipt-payable.
- FX-GAINLOSS-ROLE (ruling, door 2): the accountant names realized (and later unrealized) exchange gain/loss roles; ADR-0093 §3 amendment.
- FX-3b-SETTLE: post the realized difference when foreign items are applied/unapplied (exchange entry, reversed by mirror), using `fx-settlement.ts`, incl. the issue-with-application case; owner designation through Customize and the AI drafter.
- FX-2: the signed-in owner action to enter dated rates (explicit permission a published role includes) and a "confirm home currency" every company can reach (FX-1 ruling 1); ships with FX-3b-SETTLE.
- FX-4: period-end revaluation of open foreign items, reversed the next day (design D6).
- FX-CLOSE-HOME: close's projection check (0152) compares transaction amounts only; add home totals.
- FX-BILL-VOID: `bill_void_exact` (0182) builds its claim mirror from all original lines; filter `line_kind = 'ordinary'` before foreign bills with receipt clearing exist (refuses safely today).
- FX-READ: home currency and the rounding line on trial balance and GL detail.
