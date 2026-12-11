# CLOSE-1 — close and reopen the books per company, checked under the books lock and audited per move

Status: AMENDED (fix round done; full CI rides a train)
CI tier: pending full
Critical (migration `0141_ledger_books_close.sql`, provisional, renumbered at merge). Design `docs/design-notes/GL-CLOSE-FX.md`
§6 with design-read amendments 1-6 and ACCOUNTING-STATUS amendments 5, 9, 10. Branch `packet/CLOSE-1` from
`origin/packet/TRAIN-3` `5ea65f0fd`, `origin/main` merged at `c42d0f106`. `ledger_write_entry` is not edited. Stops: none.
Fix round per `docs/execution/reviews/CLOSE-1-review.md` ruling (items 1-4, 6, 8-11, 13, 14; 5, 7, 12 recorded below).

## Claims
1. Close (`ledger_apply_books_close`, permission `books_close` only) moves `closed_through` strictly forward; it refuses by
   name a date not after the stored one, a stale prior, today or later, a day before books start − 1, unstarted books,
   (span `year`) a day not a fiscal year end, and `ledger.closeReversalDue: N` while N scheduled reversals not posted are
   due on or before the close date (not acknowledgeable). The direction CHECK on the audit row is the second guard.
2. Reopen (`ledger_apply_books_reopen`, its own permission `books_reopen`) moves it strictly back with a typed reason
   (≤ 500 chars, refused by name over it); entries are untouched and the writer accepts days after the new date again.
3. Every move is exactly one append-only row of `platform.boundary_lock_events`; the column itself (row trigger
   `ledger_companies_closed_through_audited`) refuses any UPDATE of `closed_through`, by the setter or an owner statement,
   that is not the second half of an event row its own transaction wrote (`ledger.closeUnaudited`).
4. Close takes the company row FOR UPDATE before any check; a document a writer commits while Close waits is counted.
5. Coverage is `platform.ledger_posting_coverage` by name. Absent, refused, over budget, or listing fewer documents than
   it counts → `ledger.closeCoverageUnknown`, never acknowledgeable.
6. Known missing documents refuse unless the person typed the exact digest of that set; the close row keeps the set
   itself (`exceptions`, one seek key per document, length = count by CHECK). Over 50 refuses with the limit named.
7. A balance projection that differs from its lines refuses; books holding real lines (debit-only, credit-only and
   both-sided accounts) close. Over 50,000 lines in the months closed refuses by name with the limit.
8. A member of one company cannot close or reopen another; a grant attested in another tenant is refused.
9. After a real Close nothing posts into the closed date: the writer is the only routine that writes journal entries,
   lines or balances, no non-owner role holds a write grant on them, and every kind and date basis it accepts (manual,
   opening, open-item issue and void, instant-dated payment, stock gate, withdrawal, recognition, repost, reclass) is
   refused at the closed date.

## Decisions
- Fiscal year: no table; "Close year" = Close with span `year`. Books lock and stock lock stay separate (D12).
- Due reversals (ruling 1): a guarded by-name read of REVERSE-1's `platform.ledger_scheduled_reversals`; a no-op only
  while that table does not exist; present but unreadable as named, Close fails. Tested on a stand-in table.
- Owner fixtures that set or reset `closed_through` without a Close go through `test/helpers/ledger-closed-through-fixture.ts`
  (`session_replication_role = replica`, superuser only): journal-core, open-item-posting, hosted-card-collection.
- Granting Close also grants journal read (`ledger-capability-executor.ts` BOOKS_CLOSE): the count needs it (review 13).
- Limits (review 14, no limit raised): over 50 missing documents or 50,000 lines in the months closed refuse naming the
  limit; a month over 50,000 lines cannot close at any step until CLOSE-2 pages the check.
- Recorded (ruling): AR/AP control = subledger and "no held items" move to CLOSE-2 (review 7); reading the close review,
  the audit rows and the reopen reason in the product is CLOSE-2's (review 12).
- `open-item-fixture` narrows the unbound-permission acknowledgement to the compiled package's census, as the release
  build does for a recorded revision; the archived base of `hosted-card-collection` predates books close and reopen.
- The authored app gains two operations: the booking-slot chain digests and the X9 release-root pin are re-recorded.
- Land order: after ACCT-STATEMENTS-1, ACCT-TAX-RETURN-1 and ACCT-DOC-COVERAGE (S0) on the Books chain.

## Landing conditions (bind the integrator)
- Whichever of CLOSE-1 and REVERSE-1 lands second adds a merged-tree PostgreSQL test (close refused while a real
  obligation is due) and a control on the read; and retargets `close-route-writer` to the live `ledger_write_entry`
  (REVERSE-1 redefines it; the live-target gate names it) and adds the reversal worker to the route table (review 6).
- Review 5: on the merged tree, close once on the real `ledger_posting_coverage` with no missing document and once with
  one missing document acknowledged by digest.

## Controls (test/evidence/CLOSE-1.expected-red.json; 20, all run red at the head below)
- claim 1: `close-forward-only` (both guards removed; a same-day close commits), `close-future`, `close-own-permission`,
  `close-reversal-due` · claim 2: `reopen-reason` (a supplied reason commits), `reopen-own-grant`, `reopen-later-date`,
  `reopen-reason-length` · claim 3: `close-setter-unaudited` (the trigger; setter and owner UPDATE), `close-reopen-unaudited`
- claim 4: `close-checks-after-lock` · claim 5: `close-coverage-unknown` (unknown taken as none commits),
  `close-narrow-coverage` · claim 6: `close-exceptions-digest`, `close-exceptions-kept` · claim 7: `close-projection`,
  `close-real-lines`, `close-too-large` · claim 8: `close-company-scope` · claim 9: `close-route-writer` (0103 writer).

## Gates
See the "Fix-round gates" line appended below with real counts.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-close.test.ts` (sandbox recipe) — 21 subtests.
2. In the app, a company with books started: Tasks "Close books through", "Close year", "Reopen books to". Until
   ACCT-DOC-COVERAGE lands, Close refuses "ledger.closeCoverageUnknown".
3. Trial balance header shows "Books closed through <date>".

## Filed
- A document issued with no posting rule takes no books lock, so one dated in a closed period can still be issued
  after Close; the next coverage read shows it (generic issue-time check belongs to ACCT-DOC-POSTING).
