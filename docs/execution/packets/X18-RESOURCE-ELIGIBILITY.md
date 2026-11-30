# X18 · Resource eligibility for stored work

- Production commit `606c6e69feaf8681ac3236f28ff1d4fb772c4abf`. Migration 0090, operation reader 21, query reader 11. Critical for authority, company isolation and locking.
- A released booking hold compares one stored candidate field with any of up to 16 stored work fields, or finds a matching child or link row. The same availability and booking operations serve field service, rentals, logistics, fabrication and handyman work.
- Required own-row matching runs under ordered endpoint locks. Class admission and automatic assignment preserve each owner's eligible witnesses. Company-scoped reads check both endpoints and the related list's read permission.
- Exact text and choice comparisons, one relation hop. Child matches guide offers and automatic picks because child writers can change their rows independently. Customize authoring and AI drafting are the next slice.
- Test it yourself with `node --import tsx --test --test-name-pattern='^eligibility ' test/postgres/booking-class-reservation.test.ts` on a disposable PostgreSQL test host.
- All five [X18 expected-red controls and the existing G19 company control](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46290343886) passed. The two locking controls observe contention on independent sessions.
- [Architecture, integration and reader registry](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46290347563) passed. Both local TypeScript projects, touched compiler tests, ESLint and Prettier passed.
- [CI generated both snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46290340440). Commit `67acdd3d8` carries the schema change. The fresh-tenant replay snapshot was byte-identical.
- Refusal-code coverage includes every matching test in booking-class-reservation, booking-availability and booking-commitments.
- [All five PostgreSQL files passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46290336777), including the X20 binary serving a baseline query and refusing the eligibility release. [Migration convergence, trust and storage transitions passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46290997487) against the committed snapshot.
- Ready for the lead's Critical review and integration. Recheck reader numbers against the actual predecessor if the train renumbers them.

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46346209629
