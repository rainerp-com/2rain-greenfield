# X17-DISPATCH-S2 confirming review (Mythos, 2026-12-06)

```
VERDICT: MERGE
X17-DISPATCH-S2 fix round 1, tip 4cf37b3e1 against 257b86501. Read only; nothing run here. DEFECTS 1-3 and
NOTE 4 of my review are fixed in code. No new defect. Three notes; none blocks the merge.
CONFIRMED
- D1: test/postgres/my-jobs.test.ts:102-106 books Bea on a company B job, then creates a company A job with the
  same ID; :124-127 asserts it is absent. Control x17-s2-company is back (drops `o.company_id = working_company`,
  db/migrations/0127_booking_worker_jobs.sql:91). Run 47612267549: killed with that one message, restored green.
- D2: the digest holds window.date and membership.company (module-runtime-interpreter.ts:8785-8786). The company
  test (:369-406) and the day test (:408-459) are real: the day test moves company B's calendar so "today" is the
  next date over the same hours, and first asserts the date moved (:444-448). x17-s2-continuation-day removes only
  window.date and is killed by :453. Notice reworded (apps/web/src/component-registry.ts:3773), asserted twice.
- D3: test/unit/viewer-filters.test.ts:356-463 covers wrong owner, worker type not the link target, slot not a
  unit person position, derived condition and viewer-operand condition; :465-604 covers the tenant-shared List
  and the detail read on another type, with an admitted control. test/postgres/releases.test.ts:2297-2380 covers
  MEMBERSHIP_VIEW_READER_MISMATCH both ways. N4: trust-boundary comment at 0127:36-41, outside the body.
- No assertion weakened: the one changed assertion (:124-127) checks the same ID under a truer message.
- CI: run 47612298107 is success at f81a94bdf: 82 jobs, 80 passed, 2 skipped, none failed. The tip adds only the
  packet record. Files run 47612265622: 4 files green. Controls run 47612267549: all six killed and restored.

1. NOTE - my-jobs.test.ts:399. The company half of the digest has a test but no control. Nothing else in the
   cursor binds the company (packages/runtime/src/list-behavior/cursor.ts:117-168), so interpreter :8786 is what
   the test proves. Optional fix: a control that drops `membership.company,`.
2. NOTE - docs/execution/packets/X17-DISPATCH-S2.md:50 and my-jobs.test.ts:100-101 name the wrong cause.
   booking_endpoint does not refuse a repeated ID: its read is not STRICT (0050_booking_commitments.sql:219-222),
   so it takes whichever row comes first. The refusal comes later: the permission check against that company, or
   the STRICT owner revision read by ID alone (0126_booking_exact_sets.sql:110-111, mapped at :245). Reword both.
3. NOTE - side finding. For a repeated JOB (owner) ID every booking write is refused, so none binds the wrong
   company's job: single booking 0126:110-111/:245, set and kit 0126:383-384/:434, class commands
   0090_booking_resource_blocks.sql:742-743/:915. Reads match company and ID (0110:168, 0127:91). But:
   a. The refusal is an accident of the revision read, and it freezes both jobs. In this test's own scenario
      Bea's confirmed booking in B can no longer be cancelled, started or completed while A's twin exists,
      archived or not (the read at :110 ignores archived). Whoever may create a job with a chosen ID in one
      company can lock a job diary in another.
   b. One path is not closed. A company-owned unit whose ID repeats, added to or removed from a class whose
      owner is tenant-shared: the unit is found by ID alone (0059_booking_fulfilment.sql:560, 0090:695) and the
      company check is skipped when the owner has no company (0090:721-723). The write binds whichever company's
      unit comes first, if the caller holds member read there. Under a company-owned owner it is safe: the
      resource company must equal the owner company or the write is refused (0126:77-79).
   Own packet: yes, Critical tier, outside this merge (pre-existing; 0127 does not reach it). Smallest fix:
   refuse at create a record ID already used for that type in another company.
NOT VERIFIED
- Local git on /home/rvham/2rain-greenfield was blocked here; I read the compare and the tip tarball from GitHub.
- No PostgreSQL run. Notes 2 and 3 are read from SQL: which line raises on a repeated ID, the class case in 3b,
  and that booking functions see both companies' rows (no row filter) were not run. I did not check whether any
  released app has a tenant-shared class over company-owned units, or why two CI jobs are skipped.
- Other ID-only uses outside Booking (0063 threads, 0069 templates, the archive guards) were not followed through.
```

Orchestrator: MERGE accepted. Notes 1-2 fold into the integration (add the membership.company control; reword the cause in the record and test comment). Note 3 is chartered as its own Critical packet RECORD-ID-COMPANY-SCOPE (pre-existing, outside this merge).
