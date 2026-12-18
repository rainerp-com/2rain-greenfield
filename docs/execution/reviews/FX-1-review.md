VERDICT: FIX
(The brief's tokens are MERGE/FIX, the launcher's GO/FIX; both agree on FIX. No wrong cent was found: the FIX is
landing work in the writer queue, a dependency still under its own fix round, and one test gap; not an arithmetic
defect.)

Review of origin/packet/FX-1 @ 613821c42 (record-claim head 27ac8b5f1; FX-1's own range beed4b372..613821c42, 21 files;
base origin/packet/TRAIN-3 f94f9fa14, now on main as c42d0f106). Read by git show/diff and a git archive in
/tmp/claude-1000/fx1-review-2862816; nothing checked out, committed or pushed; no pnpm. Reviewer: Fable 5.2.
Read: AGENTS.md, docs/execution/packets/FX-1.md, GL-CLOSE-FX design note (origin/packet/GL-CLOSE-FX-DESIGN 43255970e)
and its design read (amendments 9-14, 28) with its ruling and the owner addendum (D1 signed; "ADR amendment owed
by a docs lane before any FX merge"), ME-ADDENDUM-1 read with its ruling (23, 28, 33 adopted as written; they name
FX-4, FX-RATES/ME-8 and gate c, none adds FX-1 scope; the writer queue adopted as the global order), ME-1a/FX-RATES
reviews, confirms and rulings, ADR-0093's D1 amendment on origin/packet/OWNER-DECISIONS-2026-12-11 66ec53288,
0141/0142/0143, the writer bodies of origin/packet/ME-3a 03e2c698c, REVERSE-1 80fbe7a36, ACCT-DOC-CORE 5f59e9bb7.
Run by me (node + tsx, on the archive): test/unit/ledger-fx-oracle.test.ts 5/5;
test/architecture/expected-red-live-target.test.ts 13/13; a script that finds every `original` of the 53 controls
aimed at 0143 exactly once in 0143 (53/53).

BLOCKING BEFORE A TRAIN

1. [KERNEL, landing order] 0143 is cut from main's 0103 writer, but its slot is after ME-3a, ACCT-DOC-CORE, REVERSE-1
   and ME-3b. Applied as written after them it removes their work. No ruling assigns the hand-merge to anyone.
   Where: db/migrations/0143_ledger_home_amounts.sql:91-93 (entry_kind_check without `reversal`), :94-101 (kind_shape
   without REVERSE-1's third branch), :203-458 (whole writer body), :227 and :249 (kind gates), :263 (civil-date
   kinds), :319 (line key list), :331 (manual-style role check), :385-403 and :437-438 (cost-object block and set
   lookup), :423-432 (entry INSERT without reverses_entry_id).
   Example: REVERSE-1 then FX-1 on a fresh database. 0143 applies cleanly (no `reversal` row exists yet), the kind
   CHECK and the writer's list no longer hold `reversal`, and a due reversing journal is refused
   `ledger.invalidEntry` and held. ME-3a's `dimensions` key is refused the same way. Loud, not silent: REVERSE-1's
   and ME-3a's own suites red at the train.
   What the integrator does with the map at the end of this file: re-apply the FX-1 blocks on the predecessors'
   writer and re-point the controls (the live-target gate names each stale one).
   What the FX-1 lane owes whoever merges:
   (a) the record's "Writer order" paragraph names the writer and trigger but not that REVERSE-1 also replaces
       ledger_entries_entry_kind_check and ledger_entries_kind_shape; the two lists must be unioned;
   (b) design read amendment 14 makes FX-1 the owner of every mirror path on main when it lands. With REVERSE-1
       first, the reversal mirror (kind `reversal`, original kind `manual`) needs its own test and control: a
       foreign manual journal at 1.35 reversed on a 1.40 day restores the same CAD, rate, rate row and rounding
       line. FX-1's mirror blocks are generic on original_entry, so it should pass once merged; nothing proves it.

2. [MONEY, provisional currency] FX-1 trusts `home_currency_source = 'owner'` (0143:284), and the ME-1a it merged
   (fc64e264e) still writes 'owner' for a currency nobody picked. ME-1a's confirm is FIX with fix round 2 ruled and
   not yet pushed (origin/packet/ME-1a tip is still fc64e264e).
   Where: packages/domain/src/bookkeeping/workspace.ts:89-95 (CAD preselected); 0141:132-133; ME-1a-confirm.md
   finding 1 and 1b, ruling items 1-2.
   Example: a company whose stored home currency is USD, no entry yet. The owner opens Set books start to move the
   date and does not touch Home currency. The form sends CAD, stored with source 'owner'. From then on FX-1 converts
   every USD entry into CAD at the Bank of Canada rate and stamps home CAD on every entry; the first entry freezes
   it (0143:83-84 and ME-1a's freeze).
   Fix: no FX-1 code change. Re-merge ME-1a after its round 2 lands and re-run ledger-home-amounts and
   ledger-home-currency; say in the record that FX-1 does not ride a train on ME-1a fc64e264e.

3. [PROOF] The SQL conversion is never run with a non-zero exponent.
   Where: 0143:129-133 (`power(10::numeric, exponent)`); every catalog currency has minor unit 2 (0071:26-29), so
   every PostgreSQL test runs exponent 0. Only the TypeScript oracle is tested at 2 and -2
   (test/unit/ledger-fx-oracle.test.ts:31-37).
   Example: the first 0-decimal currency added to the catalog runs an untested branch on money.
   Fix: one subtest calling north_star_internal.ledger_home_amount directly against the oracle:
   (100, 0.0093, 2) = 93, (1250, 3, -2) = 38, (1150, 3, -2) = 34, plus a half at exponent -2.

NOT BLOCKING (record, rulings, later packets)

4. The amendment-14 control proves a refusal, not the red the design read names.
   Where: test/evidence/FX-1.expected-red.json `fx1-mirror-copies-rate`; test/postgres/ledger-home-amounts.test.ts
   :1026-1132.
   It re-looks-up the rate but the home amounts are still copied, so it reds as `ledger.homeAmountMismatch`, never as
   "the void of a 1.35 invoice changed CAD". A mirror that re-converts consistently (rate, home amounts and rounding
   line all from the void's date) would be caught only by the test's equality assertions (:1104-1126), which exist
   and read right. The manifest holds one `original`/`replacement` per control and that mutation needs three
   separate sites (0143:279-280, :353-354, :367-369), so no second control can be written today. No action; recorded
   so the limit is known.

5. A zero home amount is admitted; the D1 ADR text says it is not.
   Where: 0143:120 (`home_amount >= 0` on an ordinary line); ADR-0093 2026-12-11 amendment, fix round 2 (on
   origin/packet/OWNER-DECISIONS-2026-12-11, lines 457-460): "every posted line carries a nonzero home amount".
   Example: 0.01 at rate 0.5 is 0.005, half-even 0; the line posts with home 0. Unreachable at today's CAD/USD/EUR
   rates. Needs one ruling: either the ADR says "an ordinary line's home amount may round to 0" or FX-1 refuses it.
   Same ADR text names the kind `revaluation`; FX-1 stores `fxRevaluation` (design read amendment 11). The ADR
   amendment is not on this branch (docs/decisions/ADR-0093 here still says "no conversion", :19, :320); addendum
   amendment 34 says it lands before FX-1.

6. An entry dated ahead freezes an older day's rate.
   Where: 0143:288 with 0142's lookup ("greatest factor_date <= day", refuses only when older than 5 days).
   The writer does not refuse a converting entry dated ahead. The open-item path has its own forward-date refusal
   (0102:516); I found none on the manual journal path.
   Example: on Tuesday 2026-02-03 a USD manual journal dated Friday 02-06 converts at the 02-03 (or 02-02) row and is
   frozen; Friday's rate, recorded later, never applies. Two entries of the same date also differ if one posts before
   that day's row is recorded. FX-RATES filed "date ceiling" to FX-2; FX-1 is the first consumer and its record does
   not carry it. No harm before FX-2 (finding 9). Fix: one line in "Filed" (FX-2: refuse or hold a converting entry
   dated after the newest recorded day).

7. The rate row ID is frozen by the writer only.
   Where: 0143:62, :88-90. `rate_factor_id` has no foreign key and may be NULL on a foreign entry; nothing in storage
   ties `rate` to that row. Claim 4 holds through the one writer. Cheap hardening: FOREIGN KEY (tenant_id,
   environment_id, rate_factor_id) to platform.dated_factors; leave NULL allowed for FX-3a's typed rate.

8. The rounding account is looked up only when this entry has a residue (0143:305-310), so a company with no
   rounding account posts some USD entries and is refused `ledger.unmappedRole` on others by amount. Deliberate and
   tested (test :623-627). Worth a line under Decisions.

9. Behaviour after FX-1 lands, for the orchestrator's sequencing (all loud, none silent):
   - No product path records a rate (only the test calls dated_factor_record), so every entry in a non-home
     currency refuses `ledger.rateMissing` until FX-2. The open-item post operation calls the writer with no
     handler for that refusal (0102:565, :655), so posting a USD invoice in a CAD company refuses; it is not held.
   - Every existing company is source 'backfill' or 'default', so its foreign entries refuse
     `ledger.homeCurrencyProvisional` until the owner names the currency through Set books start.
   - A database that holds a company with entries in two currencies cannot apply 0143 at all (0143:42-50), whatever
     the owner then picks. Ruled as a re-baseline (ADR-0066); say so where dev databases are rebuilt.
   - A home-currency entry in a provisional company is stamped with that provisional currency at rate 1 and the new
     key freezes it (0143:83-84). This is ME-1a's freeze restated in storage, and amendment 10 requires it (no new
     prompt for a single-currency company); recorded so nobody reads "provisional" as "still changeable".
   - ME-1a's owed company with entries cannot exist after 0143 (entries need a home currency by key). Two tests
     seed that state with triggers off (test/postgres/ledger-books-by-hand.test.ts:788, the `owe` helper in
     test/postgres/ledger-report-reads.test.ts:315-331); ME-1a's "one setting after entries" path is now dead code.

10. Two controls prove a name, not a commit, as the record says: fx1-rounding-bound and fx1-rounding-only-foreign
    are implied by I4 + I2 (with the bound loosened the same row is refused `ledger.homeUnbalanced`). The same holds
    for the re-pointed ledger-balance-sum and ledger-books-not-started. Accurate in the record; no action.

11. Leak scan: FX-1's own commits add no secret-shaped literal. The wider branch (ME-1a) changes four 64-hex digest
    pins: test/postgres/ledger-books-by-hand.test.ts:41, test/unit/inventory-definition.test.ts:317,
    test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json:3, v2-rental-chain.base-79fdcdac3.json:3. They
    are digests under a `digest` key or a pin constant, the shape already on main; listed only so the train's leak
    scan result is not a surprise.

CHECKED AND SOUND
- Arithmetic. 0143:129-133 is exact numeric: amount x rate x 10^exponent, floor, then half to even; no float. The
  oracle is BigInt only (test/helpers/ledger-fx-oracle.ts) and written from the rule. Residue = home debits minus
  home credits; positive residue goes on a credit rounding line, negative on a debit (0143:302-304, :367-369); the
  bound ceil(n/2) holds by construction. Balances, lines and the digest use the same computed home amounts.
- Balance in home currency. The deferred trigger (0143:161-201) recomputes every ordinary line from the stored rate
  (I4), then home debits = home credits (I2); it stays SECURITY DEFINER; storage tests insert with triggers live.
- Rate date and source. Lookup by the entry's accounting date, direction entry currency -> home, source fixed
  `bankOfCanada`, company row before shared row, missing and stale refuse, never 1 (0143:288; 0142:97-115). Value,
  source, date and row ID are written on the entry and enter the digest (0143:373-377).
- Home-currency entry. rate 1, home = amount, no rounding line, digest text identical to 0103's (the appended
  object is empty), confirmed by the test's independent recomputation and its control.
- Mirror. The open-item void copies rate, source, date, row ID, each home amount and the rounding line flipped
  (0143:228-247, :277-280, :353-354, :367-369); on the open-item void path the void day is never before the
  original's (0102:539), so the stored rate date stays on or before the mirror's accounting date.
- Provisional and owed. 'backfill' and 'default' convert nothing; owed posts nothing (0143:274-285); a void of an
  already-converted entry copies and needs no gate.
- Company and tenant. Every new read is keyed by trusted tenant and environment and the entry's company; the entry's
  home currency is the company's by foreign key (0143:83-84); the rounding account must be that company's, of the
  rounding role (0143:359-364).
- Grants. Only REVOKEs; the snapshot shows the two new functions with the owner's EXECUTE alone; no runtime grant.
- Caller cannot pass a home amount or a line kind (0143:319); the writer accepts neither FX kind (0143:249).
- Amendments: 9 (backfill stops and lists), 10 (digest, kinds placed, keys named), 11 (rounding account under lock 4,
  joins lock 5, unmapped refuses by name, kind `fxRevaluation`), 14 for the one mirror path on this base, 28 (three
  reds present). Addendum 23/28/33: none adds scope to FX-1; correct as the record says.
- Record: claims 1-10 true in code on this base; changedPaths equal the diff outside docs/; 66 lines.
- No other INSERT, UPDATE or DELETE of ledger_entries, ledger_lines or ledger_balances exists in db/migrations
  (older writer bodies and 0143's own backfill only); the origin
  claim view is still empty, so the changed foreign digest breaks no claimant.

NOT RUN / NOT VERIFIED
- No PostgreSQL: the 18 + 2 subtests, the 21 controls red-and-restored, the 31 re-pointed controls, and every
  PostgreSQL count in the record are unmeasured here. Traced by hand only.
- test:unit, typecheck, lint, prettier, regen-shared, schema snapshots, full CI (the record says CI rides a train).
- ME-3b (no branch yet). INV-VALUATION and REVREC packets in the same queue were not read.

HAND-MERGE MAP (what 0143 replaces; "latest before" is the body it was cut from)
Function bodies replaced:
 a. north_star_internal.ledger_write_entry(uuid,uuid,text,jsonb,text,jsonb,jsonb,uuid) - 0143:203-458; latest
    before: 0103:21-192. Same signature on ME-3a and REVERSE-1, so each CREATE OR REPLACE overwrites the others.
    FX-1's edits, in order: DECLARE (:216-219); mirror select gains home amounts and `line_kind = 'ordinary'`
    (:232-236); mirror reads the original's entry row, refuses home-only lines, reads the rounding line (:238-247);
    home currency, provisional gate, rate lookup or copy, exponent, residue, lock 4, rounding account (:272-310);
    lock 5 gains the rounding account (:315-316); accepted lines gain homeAmount (:353-356); rounding line appended
    (:357-369); digest gains the rate fields for a foreign entry only (:373-377); balances upsert and projection
    check gain home totals (:405-418, :441-457); entry and line INSERTs gain the new columns (:423-438).
 b. north_star_internal.ledger_entry_balanced() - 0143:161-201; latest before: 0071:218-226, made SECURITY DEFINER by
    0074's ALTER. Neither ME-3a nor REVERSE-1 touches it.
Constraints dropped and re-added:
 c. ledger_entries_entry_kind_check - 0143:91-93; REVERSE-1 0141:31-33 also replaces it (adds `reversal`). Union.
 d. ledger_entries_kind_shape - 0143:94-101; REVERSE-1 0141:34-42 also replaces it (third branch for `reversal`).
    Keep that branch, add `exchange` to the first and `fxRevaluation` to the second.
 e. ledger_lines_amount_positive - 0143:116-121; latest before 0071. No sibling touches it.
Sibling edits to carry into body a:
 - ME-3a (0141_ledger_dimensions.sql:78-264): `dimension_catalog` variable; mirror uses ledger_dimension_split; line
   key list gains `dimensions` (re-anchor control fx1-caller-home-refused); two dimension refusals; accepted lines
   gain `dimensions`; the member lock and intern loops rewritten; the line INSERT's set lookup uses
   ledger_dimension_join (check it yields NULL for the rounding line, which has neither key).
 - REVERSE-1 (0141_ledger_scheduled_reversals.sql:89-272): `reverses` variable; mirror admits kind `reversal` with a
   manual original; kind list, civil-date kinds and manual-style role check gain `reversal`;
   `ledger.reversalUnscheduled` gate; entry INSERT gains reverses_entry_id. FX-1's mirror blocks are generic on
   original_entry, so a reversal copies rate and home amounts once merged; it still needs its test and control
   (finding 1).
 - ACCT-DOC-CORE (0141_open_item_issue_apply.sql): no edit to a, b, c, d or e and no read of ledger lines.
New in 0143, no collision: ledger_home_amount, ledger_rounding_account, ledger_companies_home_currency_key,
ledger_entries_home_currency / _rate_positive / _home_rate, ledger_lines_line_kind, ledger_balances_home_totals,
ledger_entries_exchange_key, ledger_entries_fx_revaluation_key, the eight columns.

FOR THE OWNER
The foreign-currency arithmetic checks out: I found no wrong cent, every entry balances in Canadian dollars, a void puts back exactly what the invoice put in, and nothing crosses companies. It is not ready to merge yet because it was built beside three other changes to the same posting core and must be combined with them by hand, and because the home-currency form it relies on still has the known fault where an untouched form can switch a US-dollar company to Canadian dollars.
Once it lands, no foreign-currency invoice or journal can be posted to the books until the next piece (entering exchange rates) is in, and each existing company must confirm its home currency once before foreign amounts convert.

## Orchestrator ruling (2026-12-11)
FIX. No wrong cent was found; this round makes FX-1 safe to land in writer order (after ME-3a, REVERSE-1 and ME-3b).

(1) Make the 0143 writer change a minimal, clearly marked patch, and record the hand-merge map in the record. Restore the two omitted constraints. The integrator re-cuts 0143 on top of the ME-3a and REVERSE-1 bodies that are on main at landing, keeping reversal and dimensions, and adds amendment 14's reversal-mirror test and control there. Blocking for the train only.
(2) A preselected currency the owner never touched must never count as an owner choice. Merge the current ME-1a tip (ME-1a fix round 2 is in flight; if it is not AMENDED when you finish, record "re-merge ME-1a at integration" as owed). Add an FX-1 test: an untouched preselect on a USD company does not convert to CAD, with a control.
(3) Add a direct PostgreSQL subtest of ledger_home_amount with test-only currencies of 0 and 3 decimals, with a control.
(5) Follow the D1 ADR as written; do not change it. An ordinary line never stores a home amount of 0, so any residue goes to the rounding line. Use the ADR's kind name `revaluation`. If the ADR cannot be followed, STOP with the reason.
(7) A foreign-currency entry requires a non-null rate_factor_id with a foreign key. Test and control.
(6) Record it as binding on FX-2: a converting entry dated ahead of the rate date is refused. (8), (10) and (11) are notes in the record.
(9) For the owner: after FX-1 and before FX-2, foreign-currency posting stays off, and each company confirms its home currency.
Reviewer: Fable 5.2 (Critical: money).
