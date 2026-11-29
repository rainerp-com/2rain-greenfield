# G12 slice 1 · Untaxed open-item posting

Ready for the integration train. The posting implementation is at `b8fb356cfba2e9c2daeeff66be3b043ba3abbf09` on `packet/G12-DOCUMENT-POST-s1`. Migration `0083` (renumbered from 0080 at TRAIN-AH) adds the disposition table and operation reader floor `15` gates the declaration.
A tenant-declared invoice, credit note or receipt issues with a balanced journal entry derived from its stored figures and allowed roles. An unapplied receipt credits receivable.
A void mirrors the original accounts and amounts on the later of the business day and issue date. Closed books refuse with the closed-through date.
Every issue and void records an entry or a reason in its transaction. Apply refuses when exactly one end has an issue entry.
Slice 1 covers untaxed receivables with one active account per role. Tax, payables, account-map qualifiers, billing supply and Customize follow in later slices.
All 66 tests passed across the posting, open-item and journal suites. [PostgreSQL run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46221173067)
All seven G12 mutations failed for their declared reason and passed after restoration. CI regenerated both schema snapshots. [G12 controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46221173506) · [Schema snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46221173081)
The 18 repointed ledger controls also passed. [Ledger control run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46220183296)
Review the grant and header lock, journal backstop, void after account retirement, and agreement between aging and the journal. [Silent-harm review prompt](./G12-DOCUMENT-POST-s1.review-prompt.md)
Test it yourself with `node --import tsx --test test/postgres/open-item-posting.test.ts` on a Docker-enabled test runner. The 7.00 invoice produces a 7.00 debit to receivable and credits of 4.00 and 3.00.
Local gates passed preflight, language coverage, all 313 architecture tests, and 80 compiler and module-press tests.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46229403241
Amendment 5 (role per supplied line) deferred to BILLING-SUPPLY-SEAM (gate before slice 4).
Before the first tenant, prove the preceding serving binary refuses floor 15 and still answers a query. Before starting books with live unposted items, provide a confirmed catch-up or opening entry.
