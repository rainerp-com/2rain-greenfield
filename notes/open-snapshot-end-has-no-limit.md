by DESK, 2026-12-31T03:01Z

A snapshot in request-context.ts sets a limit of time on each read, but not on its own opening and its end (`#open`, `#endWithLivePolicy`), unless whoever opens it hands in a deadline: `withManyReads` hands none. The end looks at the session row of a signed-in person, so behind a long save of the same person it can wait. Cure: go by `requestDeadline` there too; look at the tests that count the statements of a page. Rights and speed: Critical, one read. After 296 is on main.
