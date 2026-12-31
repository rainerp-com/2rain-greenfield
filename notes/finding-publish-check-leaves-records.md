by LIST-LOOK-1, 2026-12-31T20:12Z

IS IT TRUE? YES, by the code and by our own test (read at 1d898aa5ff). The check before a version goes live makes its trial records in the tables of the COMPANY ITSELF, each in a transaction of its own that is committed, and archives them afterwards. A process that ends in between (restart, power, kill) leaves them live.
- Where: packages/postgres-provider/src/release-verification-service.ts (`#executeForPersist`, `archiveProbeRecords`), called by `approve` in customization-service.ts; the staff worker of the real sign-in checks its candidates through the same service, so it is not only this road.
- Known and half cured by PUBLISH-RETRY-1: test/postgres/verification-retry.test.ts kills the process at three points and asserts that something IS left live; the NEXT check of the company finds it by its change documents (never by name) and archives it first (`#recoverLeftovers`, verification-leftovers.ts).
- What stays wrong: until somebody publishes again nothing takes them away, so nobody should have to archive 2,122 by hand, but nobody is told either; and archived ones stay for ever, with their change documents.
- Not known yet: whether they are seen in lists and reports while a check runs. Being looked at with the measurement (finding publish-takes-minutes).
Until it is cured: after an interrupted publish, publish again (the same change will do); do not archive by hand.
