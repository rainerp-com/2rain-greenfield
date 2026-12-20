FIX LANE PUBLISH-RETRY-1. Continue branch packet/PUBLISH-RETRY-1 from its current tip (git fetch origin; git switch packet/PUBLISH-RETRY-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/PUBLISH-RETRY-1.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
RULINGS (second fix round):
1. H3 is the blocker. Reproduce it first on PostgreSQL with a type that has a total over its lines, on the combined business: kill the check, retry, see the refusal. Then the reviewer's smallest fix: no exact-revision rule; before each archive, under the same lock, read that record's change documents again, refuse only if they differ from the proof (somebody wrote to it since), and archive at the row revision just read. A header whose stored total a line write refreshed must be recovered; a record that a person changed must still be refused by name. Tests for both, controls for both, re-point m1-proven-revision.
2. Push that, then merge origin/packet/BATCH-247 (at least commit 3f7353e6e). It fixes archiveInDependencyOrder: the start-up pass tests plan.predecessors, not waiting, because an empty group could start a later group twice. Your branch has the old line; git may keep it silently if the context differs, so check that plan.predecessors is there and that the control publish-speed-3-started-once reds.
3. Push that, then merge origin/packet/BATCH-248B (newest) and do the ports the review lists, including its two SILENT misses: the leftover codes built from VERIFICATION_REFUSAL_SENTENCES, and leadWithVerificationSentence at every admitReleaseVerifiedHere. Keep both beforePersist and leftovers in release-verification-service.ts. A test for each silent miss. Next free shard numbers on that tree.
4. If a stuck draft's leftovers cannot be cleared, the owner must be able to learn it without the server log: one plain line on the draft's own page is enough; if that is more than small, write it down as a follow-up instead.
5. Gates after the last merge also include all of test/architecture, pnpm test:compiler and pnpm test:integration.

===== REVIEW =====
VERDICT: REVISE 1a4777600

# PUBLISH-RETRY-1 — delta read (r1 was a3db42d13, kept as PUBLISH-RETRY-1.r1.md)

Read `a3db42d13..1a4777600` and trial merges (`git merge-tree`) onto origin/claude/batch-247
(21f7f0947) and origin/packet/BATCH-248B (2c7bc45e3). Nothing was run. Line numbers at 1a4777600.
RVS = release-verification-service.ts, VL = verification-leftovers.ts, MRI = module-runtime-interpreter.ts,
CAR = composed-application-runtime.ts (all under packages/postgres-provider/src).

One thing blocks, and it comes from the fix for my own r1 M1: the new exact-revision check refuses,
for good, the retry of any business whose records carry a stored total over their lines. Everything
else from r1 is closed, and still nothing a person wrote can be archived.

## High (blocks)

### H3. The proven-revision check (M1 fix) refuses a header whose own probe lines moved its revision
- Where: RVS:2492-2501 (`if (proven !== undefined && revision !== proven) throw touched(...)`), with
  `proven` = the revision of the record's last change document (VL:163-169).
- Why the two differ without anyone touching anything: a line write refreshes its header's stored
  totals in the same transaction. `refreshStoredTotals` updates the header through `updateRecord`,
  which always adds 1 to the header's revision (MRI:5387-5391, MRI:8971-8974), and the change is
  filed inside the *line's* change document as `header.<id>.<field>` (MRI:5244-5251). The header gets
  no change document of its own. One change document per invocation is a table rule
  (0006: `trust_business_change_documents_invocation_unique`). Line fill does the same on purpose
  (MRI:1777).
- Scenario: any order, quote, invoice or bill type with a total over its lines. Verification creates a
  probe header (revision 1, one change document) and a probe line with an amount (header row is now
  revision 2). The check is killed. On the retry the header is a proven leftover at revision 1, its
  row says 2: `VERIFICATION_PROBE_RECORDS_TOUCHED ... someone has changed them ... ask support`, on
  every retry, and at every start for a first-party release. Even with no line at kill time, the
  recovery archives children first, so archiving a leftover line can move the header before its turn.
  That is the permanent refusal this packet exists to remove, with a sentence that blames a person,
  on exactly the record shapes the purchase and sale cycles use.
- Why the lane's runs are green: kills were run on distributor and measured only; the combined
  business is verified but never killed (verification-retry-3.test.ts:78-138). The record lists it
  under Not verified ("a probe whose own writes bump a revision with no change document ... would now
  be refused as touched"). I did not run it; the mechanism is read from the code above. If the lane
  can show that no probe line ever changes a header total, say so with a killed run on the combined
  business.
- Smallest fix: do not require row revision == last change-document revision. Close the r1 M1 window
  another way: just before each leftover's archive, re-read that record's change documents and refuse
  as touched only if they are no longer exactly the ones the proof saw (a person's edit always writes
  one); archive at the row revision just read, as the normal cleanup does. Keep the `moved` re-check
  for a revision that changes during the clear or archive. Then one test: kill a check on a business
  with a totalled header and a line (the combined business), approve again, approved, nothing live.
  The `m1-proven-revision` control and its test case (a row revision moved by hand with no change
  document) must be re-pointed to an edit that writes a change document after the proof.

## r1 items

| Item | Closed? | Evidence |
|---|---|---|
| H1 | Yes | RVS:566-571 salts when `findings.attempted \|\| findings.leftovers.length`; `attempted` = any change document by the verifier under this release among candidate records (VL:128-134), so a recovery cut after archiving another draft's records is seen. Test retry-3 second case kills the recovery after 9 serial archives and asserts the key-reuse precondition. Controls `h1-salt-after-any-leftover` (old condition back) and `h1-attempted`: mutate the claimed lines, kill messages are that test's assertions. |
| H2 | Yes | Own leftovers first, re-read, only they refuse (RVS:574-601); other releases one at a time, failures collected and logged by release and record (RVS:602-641). Control `h2-other-drafts-refuse-nothing` re-throws in the catch. |
| M1 | Closed too hard | See H3. |
| M2 | Yes | VL:245-248; control removes the clause, killed on the combined business ("is a leftover candidate"). |
| M3 | Yes | Control removes both clauses; killed by "the retry archived a record that existed before the killed attempt". |
| M4 | Recorded; port notes below | |

- Does H2's second pass hide a failure that must refuse? No. A release is admitted only on its own
  scenarios and its own cleanup; its own leftovers still refuse; with the salt (H1) another draft's
  live leftovers cannot collide with its probes. What it does hide from the page: a stuck draft is
  only in the server log (`console.warn`), and its pass stops at the first failure, so most of its
  records stay live and are retried at every later check. Low; the record says so.
- Can a person's record be archived: no change to the r1 answer. The proof rule is tighter (M2), the
  archive still reads only companies verification created, and H3's fix must keep "any change document
  not in the proof = touched".
- Tests weaker: no. The abandoned-draft case moved whole to verification-retry-4 (same asserts,
  read side by side); verification-retry keeps the three kills and the "existed before" guard.
- New Low: `attempted` scans only candidate records' documents, which is what is needed. The second
  pass swallows a `TOUCHED` or connection-wait error of another draft into the log line (intended).

## Ports

### origin/claude/batch-247 (21f7f0947)
- Product code merges with no conflict and I read the result: CAR's `withReleaseScopeLock` takes
  `releaseScopeLockKey(identity)`; the three `ensureReleaseAdmitted` calls keep
  `leadWithVerificationSentence`; RVS merges clean. No silent loss found.
- Conflicts are list files only: ci.yml, package.json, run-matrix.sh, test-lock-observability,
  reachability-producers. Shards: batch-247 already uses 154-164, so 154-157 here must become the next
  four free numbers; regenerate, do not hand-append (producer order).

### origin/packet/BATCH-248B (2c7bc45e3, carries STAFF-APPROVAL-MERGE-1)
- CAR merges silently and correctly: the merged `withReleaseScopeLock` keeps 248B's lock timeout and
  takes the key from `releaseScopeLockKey` for lock and unlock; no second copy of the key string is
  left in packages/. The staff worker and the ERP drafting lock both go through it.
- RVS conflicts in two places (the 4th parameter of `#executeForPersist` and its call): keep both,
  `leftovers` and `beforePersist`. `beforePersist` must run after the executed result conforms and
  before the persist thunk is *returned*; the evidence itself is still written only after
  `runThenCleanup`. The witness is an upsert, so a salted retry with a new
  digest is accepted.
- customization-service.ts conflicts in two hunks around the staff worker's admission. Not in
  conflict, so easy to miss:
  1. `VERIFICATION_PROBE_LEFTOVER_CODES` (248B customization-service.ts:7059-7062) lists only
     `..._LEFT_LIVE` and `..._RECORD_UNREADABLE`. After this packet the staff worker would report
     `VERIFICATION_PROBE_RECORDS_TOUCHED`, `VERIFICATION_LEFTOVER_CLEANUP_FAILED`,
     `VERIFICATION_CLEANUP_INCOMPLETE` and `VERIFICATION_CLEANUP_CONNECTION_WAIT` as "not
     reproducible", which is false and hides their sentence. Build the set from the keys of
     `VERIFICATION_REFUSAL_SENTENCES`.
  2. `admitReleaseVerifiedHere` at 248B customization-service.ts:5117 (5175 merged) ends in
     `throw error`: it needs `leadWithVerificationSentence(error)`. The worker's call at :4484 merged
     sits inside the conflict; keep 248B's catch and add the sentence there too.
  3. Both `admitReleaseVerifiedHere` call sites run under `#locked`, so the worker's check sees the
     lock held and recovers; nothing to change.
- Also conflicts: PUBLISH-SPEED-3-CLEANUP.expected-red.json (take this branch's two re-pointed
  entries on top of 248B's), and the list files. Shards: 248B uses up to 170.

## Not checked
- Nothing executed. H3 is from reading; I did not confirm which shipped definitions have a stored
  header total that a probe line changes, nor whether an archive of a line refreshes it.
- The six new controls were read, not run red.
- The merged trees were read at the lock, the admission calls and the conflict hunks only.
- Hosted time of the four shards; the Customize page and start-up log end to end.
