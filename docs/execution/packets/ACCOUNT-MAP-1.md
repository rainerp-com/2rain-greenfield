# ACCOUNT-MAP-1 — the owner chooses which account a use posts to

Status: STOP (the page's read needs one database function grant the design does not name; everything else is built)
CI tier: pending full
Branch `packet/ACCOUNT-MAP-1` from `origin/packet/BATCH-251L` `b242149d0`. Money, one permission. Do not join it before the ruling: the page is there but every review is refused.

## STOP: the one grant
`GRANT EXECUTE ON FUNCTION platform.ledger_account_choice_read(uuid,bigint,uuid) TO north_star_runtime;`
- Why: the design asks the page to show the active accounts by code and name and the current choice. No function the app may run returns them, and the app has no right on those tables. The design names a permission and "no table grant", but no function grant; POSTING-RULES-3 stopped for the same kind of grant.
- What it would give: a read of one company, only on the live release, only for a person who holds `books_configure` there. Active accounts, code, name, current choice, map version. No amount, no inactive account, no tax account. It writes nothing and is revoked from PUBLIC.
- If yes: turn the commented last line of migration 0223 into that statement, delete `PROPOSED_GRANT` and the "until its read is allowed" subtest from `account-choice.test.ts`, regenerate the schema snapshot, set the status to BUILT.

## What exists, what was missing (file evidence)
- `ledger_apply_map_put` (0093) stores a choice and already refuses another company, another kind, an inactive account and a stale version. Only test fixtures declared an operation for it.
- The starter chart has two cash accounts (0074), so a refund is refused `ledger.ambiguousRole`; the owner had to switch one off.

## Built
1. Page "Posting accounts" of a company, linked from the company page, with one Task, "Choose account": a use in words ("Cash") and an account by code or from the list. The review shows "Cash (now: 1010 · Bank)" and the new account; confirming binds that account's id, code, name and the map version.
2. The executor reads the same facts again in the write transaction and refuses if any changed (`account-choice-review.ts`). The page offers no tax use, no tax qualifier and no currency.
3. Permission `bookkeeping_account_choose`, scope one company. Migration 0223 makes the capability explicit-only: Admin's "all" and the demo roles do not get it; the owner seat, or a role that names it, does.
4. The two "More than one active … account" sentences now say: open the company, then Posting accounts.
5. Release rebuilt on 251's lineage with one new entry; no re-baseline.

## Decisions (one line each)
- A second page, not a 25th button: a page may hold 24 Tasks (`schemas.ts:1365`) and the company page has 24. The limit is not touched.
- Any record type with a second page over the same read now links to it; today only companies have one. Board and map drafting offers compared before and after: the same.
- Migration 0223, not 0226: the loader refuses a gap. Provisional.
- Files beyond the design's list: executor, engine-grant mirror, review file, both composition roots, `builder.ts`, `surface-composition.ts` (one function), `capability-children.ts`, the AI coverage table (one row).
- The billing fixture's own map operation now uses the new permission, named on a fixture role; before, it shared "Put account", which would have become explicit-only there. `withoutBooks` drops the new page. No assertion was removed.
- Pins moved by one page, one operation and one permission: counts, two booking replay digests (old and new application compared: only those additions differ), the slip root, and reader floors (the base application now needs catalog reader 24). `withoutCommerceReaders` leaves the new operation out, so lower floors are still measured.

## Owner may change
- OWNER 1 (a): a new permission that no existing role gets by itself. No tax role.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16)
- typecheck 0 errors; eslint and prettier clean on touched files; `regen-shared --check`, release `--check` and `expected-red validate` pass.
- PostgreSQL, files run to green: account-choice 11/11; stock-account-setup 2; engine-grants-explicit 6; staff-owner-seat-boundaries 2; open-item-taxed-posting 10; open-item-issue-confirmation 4; open-item-issue-apply 37; ledger-books-by-hand 50; ledger-recognition 24; docgen-bill 20; billing-supply-posting 3; line-pricing-posting 2; posting-rule-step 3; staff-deposit-settlement 1; fab-gaps-2 2; logic-block-rederive 1; learn-guide 1; page budget 1.
- migrations 7/10: the three snapshot tests fail here because this machine sorts the two `attest_booking_approval` overloads the other way. The committed snapshot holds the same entries, compared ignoring order.
- Unit: the whole suite ran, in two parts, while pins were being corrected. Every file that failed passed on re-run (843/843 affected unit and compiler tests; compile-perf-combined alone 1/1). Integration 467/468, then the render golden re-recorded (only the release hash moved).
- Architecture 394/401: one page count corrected; six fail in this sandbox only (`docker ps` missing, running as root).
- Compiler 235/242: five pins corrected. The two compile-time budget tests refused to measure on a busy machine and pass alone (7/7).
- An existing company upgrades from the previous release with its accounts unchanged, then chooses (second test in `account-choice.test.ts`).

## Controls (`test/evidence/ACCOUNT-MAP-1.expected-red.json`)
All five run red and restored: `account-choice-explicit-only`, `account-choice-read-company`, `account-choice-engine-company` (the table's foreign key still stands behind this one), `account-choice-kind`, `account-choice-shown-is-stored`.

## Not verified / follow-ups
- The design's click (a refund refused, choose Bank, the refund posts to 1010, the trial balance shows it) was not run. The test shows the same resolution rule for a revenue posting: ambiguous before, the chosen account after.
- The part of the test after the first two subtests runs with the proposed grant applied by the test itself. It is not evidence that the page works without it.
- Below the page, a holder of the permission who could confirm a hand-made request with a plain account id still meets the engine's older contract, which also accepts tax uses. No page builds such a request; closing it needs a rule in the engine (tax is the owner's).
- A choice stored for one currency wins over this one. No page can make one, and the review does not show it.
- No Chromium run; pages were read over HTTP. No CI run.

## Test it yourself (after the grant)
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/account-choice.test.ts`: 11 pass, about two minutes.
2. As the owner, set up the starter chart (1000 and 1010 are both cash) and post a refund: it is refused and names Posting accounts.
3. Open the company, Posting accounts, Choose account: type Cash, pick 1010, Review, Confirm. Post the refund again.
