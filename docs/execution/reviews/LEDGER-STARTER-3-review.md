VERDICT: FIX

Packet LEDGER-STARTER-3, tip e42d85230 (record-claim head 183f5b4ea), base origin/packet/TRAIN-3 5ea65f0fd.
Reviewer: Fable 5.2 in place of Mythos (handoff ruling 2026-12-11 03:54Z; Mythos at its weekly limit).
Production defects: none found. The FIX is tests, controls and record/ADR wording only (findings 1-3, 5); the
migration SQL needs no change unless the owner changes a name (finding 6) or the WIP slot's key (finding 4).
Money arithmetic: the packet contains none (seed rows and one designation table; the only amounts are integer 500
minor units in test journals).
Not run: PostgreSQL tests and the five expected-red controls were traced by reading, not executed (no PG suite was
started). The ADR/migration role pin was re-derived with a standalone script: 40 pinned = 40 seeded, same order,
13/8/3/4/12. Each control's `original` occurs exactly once in 0141; all five control names are unique repo-wide.
Shard postgres-64 = 270 + 15 = 285 s, under the 480 s budget.

FINDINGS

1. [missing test + control] "RLS forced, no grants" on the new table has no test; "insert-only" is half tested.
   Where: docs/execution/packets/LEDGER-STARTER-3.md:30 (claim 4); db/migrations/0141_ledger_starter_roles.sql:59-63;
   test/postgres/ledger-starter-roles.test.ts:353-365; test/evidence/LEDGER-STARTER-3.expected-red.json (no entry).
   What: none of the packet's 8 tests reads relrowsecurity/relforcerowsecurity or the privileges of
   platform.stock_wip_accounts, and no catalog-wide test covers the table (trust-substrate.test.ts:930-945 names
   five trust tables only). The only guard is the schema-snapshot comparison (test/postgres/migrations.test.ts),
   which catches a stray edit to 0141 but passes any change that regenerates the snapshot with it, and states no
   rule. Earlier ledger packets carry this as a named test with controls (`ledger-no-table-grant`,
   `tax-forced-rls`). The insert-only subtest tries DELETE only and has no expected-red control.
   Failing example: change 0141:62 to `NO FORCE ROW LEVEL SECURITY`, or add
   `GRANT INSERT ON platform.stock_wip_accounts TO north_star_runtime;`, and regenerate the snapshot (as every
   migration packet does): all 8 packet tests and the snapshot check are green, and the staff runtime can now
   designate a company's WIP account. Delete the trigger at 0141:59-60: a test reds, but no manifest entry proves
   it.
   Fix: one subtest that asserts relrowsecurity AND relforcerowsecurity and that no non-owner role holds any
   privilege on the table (same shape as "no non-owner role holds a ledger table privilege and RLS is forced" in
   test/postgres/ledger-journal-core.test.ts), extend the insert-only subtest to UPDATE and TRUNCATE, and add three
   controls: FORCE -> NO FORCE; an added GRANT; removal of the immutable trigger (declare node's missing-rejection
   text for the last one). Pin whichever the live-target gate cannot classify in PINNED_UNCLASSIFIED.

2. [record] Claims 3 and 5 have no control, and the record says one covers claim 5.
   Where: docs/execution/packets/LEDGER-STARTER-3.md:29, :31, :44; test/evidence/LEDGER-STARTER-3.expected-red.json
   entry `wip-designation-enrolled`; test/postgres/ledger-starter-roles.test.ts:234-255, :336-349.
   What: `wip-designation-enrolled` reds only the designation subtest (ledger-starter-roles.test.ts:307-317). No
   mutation in the manifest reds "a non-enrolled company still posts" or "a company on starter v2 is unchanged".
   Those are regression tests of behaviour the migration does not touch, so no string mutation of 0141 can red them;
   that is acceptable, but the record must not list a control for claim 5. Claim 3's last sentence (re-running Set up
   chart with v3 on an existing chart refuses ledger.chartCodeTaken) is asserted with no v3 test.
   Failing example: a later packet adds a role refusal for work_in_progress in ledger_write_entry; the claim-5 test
   reds as intended, but nothing in this packet's manifest proves that test can red.
   Fix: record line 44 -> "claims 3 and 5: positive tests, no control (no code in this packet to mutate)"; either
   add one books-by-hand assertion (v3 on a company that already ran v2 returns ledger.chartCodeTaken) or drop the
   sentence from claim 3.

3. [missing test] Starter v3 is checked by account code and count only; labels and copied rows are unpinned.
   Where: test/postgres/ledger-starter-roles.test.ts:202-232; test/postgres/ledger-books-by-hand.test.ts:1393-1409;
   db/migrations/0141_ledger_starter_roles.sql:24-37.
   What: the v3 subtest compares only the ten added (code -> role) pairs and `v3.length`; books-by-hand compares
   fact names (`account<code>`) only. Nothing asserts that the rows copied from v2 kept their role, label and
   jurisdiction, or what the ten new labels are.
   Failing example: change 0141:25 to `SELECT starter_id, 3, account_code, kind_role_id, default_label||' (old)',
   jurisdiction`, or change the 6800 label to 'Unrealised exchange gain or loss': every test stays green and every
   new company's chart carries the wrong labels (a mislabelled realised/unrealised pair would send a bookkeeper to
   the wrong account).
   Fix: in the v3 subtest compare v3 minus the ten codes to v2 on (code, role, label, jurisdiction) with deepEqual,
   and pin the ten (code, role, label, 'CA') rows in NEW_ACCOUNTS. Optionally one control (swap two new labels).

4. [design carry, non-blocking] The WIP slot allows many WIP accounts per company, forever, with no state checks.
   Where: db/migrations/0141_ledger_starter_roles.sql:44-60; compare db/migrations/0104_stock_accounting_rails.sql:2-8
   and :109-123.
   What: the key is (tenant, environment, company, account), so a company may carry any number of designated WIP
   accounts; the table is insert-only and its FK pins the origin row, so a designation can never be withdrawn or
   replaced. Enrolment (0104) requires its two accounts to be active, of the right kind, zero-balance and free of
   unmirrored entries; the WIP trigger checks kind only (0141:52-55), not `active`, not balance.
   Failing example: the production packet's issuer designates account 1250 while it already holds a 500.00 manual
   journal (allowed today, see test :245-253). INV-VALUATION I7 (WIP account balance = sum of open WIP pools) is
   then false from the first minute and nothing can undo the designation.
   Fix: none required in this packet if the owner of the slot is named: add to "Filed" that the production packet
   (INV P9A) must (a) decide one-per-company versus many before the first row exists (changing the key later means
   replacing an insert-only table), and (b) carry the active / zero-balance / no-live-entry checks in its issuer.
   If one-per-company is already the intent (I7 reads that way), change the key to (tenant, environment, company)
   now while the table is empty.

5. [ADR wording] The amendment text becomes false the moment it lands, and two older lines now disagree with it.
   Where: docs/decisions/ADR-0093-ledger-and-posting-rules.md:107-119, :19, :378-383.
   What: (a) :107 says "owner ratification of these ten names owed before merge"; on main that sentence is wrong
   by construction. (b) :378-383 (door 2) still reads "Ratified by the owner, 2026-11-25 ... The §3 list is
   ratified as written", with no mention of the 2026-12-11 additions. (c) :19 still says "Currencies stay separate
   in v1, with no conversion" while §3 now lists exchange_realised and exchange_unrealised; the D1 amendment lives
   in packet OWNER-DECISIONS-2026-12-11, which is in FIX and edits the same file.
   Failing example: a later reader of main sees ten roles "owed ratification" and cannot tell whether they were
   ratified; a lane reading :19 concludes the exchange roles are unreachable.
   Fix: at the merge gate, replace the :107 parenthesis with "ratified by the owner, <date>" and add one sentence
   to door 2 naming the ten additions and their date. Land OWNER-DECISIONS-2026-12-11 before or with this packet,
   or add a pointer at :19; expect a hand merge on ADR-0093.

6. [owner decision before merge] Two things freeze with the names that the record leaves for later.
   Where: db/migrations/0141_ledger_starter_roles.sql:10-19; docs/execution/packets/LEDGER-STARTER-3.md:20-24;
   docs/decisions/ADR-0093-ledger-and-posting-rules.md:92-93 ("IDs, classes and normal balances may not" change).
   What: (a) Spelling. `exchange_realised` / `exchange_unrealised` use the British -ise. The repository's own
   permanent names use -ize (`recognized_through`, `recognized` 56 times in code against 7 `recognised`), and
   Canadian accounting usage is "realized". `labour_applied` is the normal Canadian spelling and is fine.
   (b) Class and normal side are as permanent as the name, but the record defers the accountant to "confirm
   placement" after merge. Placement on the statements can move later; class cannot: asset_disposal is Income,
   both exchange roles and purchase_price_variance, production_variance, inventory_adjustment are Expense,
   labour_applied is a credit-normal Expense.
   Failing example: the accountant later wants disposal gains and losses, or exchange differences, under a
   different class (for instance exchange under other income): after the first company posts, that is a rewrite of
   every stored line.
   Fix: put both questions in the owner's ratification table (realised vs realized; "class and normal side are
   also permanent - accountant to confirm class before merge, placement any time"). A rename is a small edit
   (0141, the ADR §3 amendment, ledger-starter-roles.test.ts, the record) plus the GL-CLOSE-FX design note and any
   FX lane brief that already uses the name, while nothing has posted.

7. [gates] The cited gates are plausible but incomplete; none is the Critical gate.
   Where: docs/execution/packets/LEDGER-STARTER-3.md:2-4, :40, :46-51.
   What: full CI not run (charter); three Docker-only architecture tests not run and the full architecture suite
   hung locally; the schema snapshot was regenerated locally on apt PostgreSQL 16 with two overloads re-ordered by
   hand (AGENTS section 5 has lanes take snapshots from CI); this review executed no PG test either. "5/5 killed"
   is consistent with a line-by-line trace of all five mutations (each reds exactly the named subtests; the three
   WIP controls red as "Missing expected rejection: <message>", which the manifest patterns match).
   Carry for later packets: ledger-starter-roles.test.ts:155 and :186 hard-code 30 and 40 roles, and :157 replays
   every later migration over a database that already holds a posted entry, so FX-1's NOT NULL home-amount columns
   and any later role addition will red this file and must edit it.
   Fix: none in the packet; the train's full CI (including the snapshot check and the three Docker-only tests) is
   the gate, after the finding-1 to -3 additions.

Verified in code, no finding: role rows, classes and signs against the three design notes and PROCURE-TO-PAY D14;
ADR order = seed order; v3 codes collide with no v2 code; both foreign keys and the kind trigger (account kind is
fixed, 0071:295); no writer, planner, operation or TypeScript role list in the diff (counterRoles in
packages/canonical-model/src/open-item.ts unchanged); merge-time renumbering rewrites the test's migration stem.

FOR THE OWNER
No fault was found in the ten new account kinds or the new starter chart, and a company that already has books is untouched; the packet goes back for a few missing safety tests and some wording, about an hour of work.
Before you approve the names, decide one spelling (exchange "realised" or "realized") and have your accountant confirm which statement section each kind belongs to (income or expense), because that is locked together with the name.

## Orchestrator ruling (2026-12-11)
FIX: findings 1, 2, 3, 5 and 7 adopted (tests and controls for forced RLS/no grants and insert-only; controls for claims 3 and 5; pin every copied v2 row and the ten new labels and roles; ADR wording that stays true on main, annotated not rewritten, consistent with OWNER-DECISIONS-2026-12-11; derive role counts instead of hard-coding 30/40). Finding 4 is carried to the production packet that first writes WIP (recorded there). Finding 6: rename to the repository's spelling, exchange_realized and exchange_unrealized, before anything freezes; the full permanent role list (names, class, normal side) goes to the owner before merge, and this packet does not merge until the owner approves it. Reviewer: Fable 5.2.
