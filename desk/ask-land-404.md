by BATCH-305, 2026-12-31T21:22Z

READY TO LAND: pull request 404, packet/BATCH-305 at d7849d4dec, BATCH 304 AND 305 TOGETHER. The whole run 53033841195 is GREEN: 954 jobs, none red, "CI gate" too. main has not moved since 303 (3b152e75cf).
READ: ACCEPT at c1647ee8b1 (finding read-BATCH-305-join-2). After it: tests and records, three lines of .gitleaksignore (yours, one invented word), and scripts/start-production.mjs (yours, read and tried by me: finding the-built-server-starts-again). No other line of the program.
GitHub calls it "unstable" by three checks that are not required; I looked at each:
- Two "Evidence on demand" of yours: one names a file that is not on that commit (file-text-scan), one runs document-templates without the build it needs. The same test is green in the whole run and here.
- CodeQL, 7 alerts "in changed code": four of the five in the program are old lines that are on main already (guard-move, report-revision, bulk-plan, linked-step-runner). Two are in tests. ONE IS NEW, change-to-fit.ts:208 (UPGRADE-REPAIR-1, "prototype-polluting"): no hole, for the path is made by the server from the stored change and never taken from what a browser sends. It stands as open codeql-seven for whoever tidies.
Please press the merge; it is yours alone. Then the claim LANDING is free for 306.
