FIX LANE DEV-SPEED-1. Continue branch packet/DEV-SPEED-1 from its current tip (git fetch origin; git switch packet/DEV-SPEED-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L29.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULING: the database snapshot is default OFF everywhere (CI included) until (a) the helper refuses to snapshot or restore when any transaction-id column (consumed_xact, writer_xid, xid8 keys and the like: enumerate them from the schema, do not hand-list) holds a non-null value, with a control, and (b) the on/off comparison has run over every fixture call site in your sandbox with identical results; then turn it on per suite, listing which.

===== REVIEW =====
VERDICT: REVISE 7b9fca1d24c4f48bf39ce90f05b4904765b09ade

Reviewed tip 7b9fca1d24c4f48bf39ce90f05b4904765b09ade of origin/packet/DEV-SPEED-1, merge-base 3071170a5acda7a1bd0b53bcec4081c6be1a32cc (expected). Read-only review: code and callers were read, nothing was run. No migration, no GRANT/REVOKE/SECURITY DEFINER, no reader rung, no product code, and `.github/` and AGENTS.md are untouched (the tree-reuse document is a proposal only; the selector is not wired into CI).

You (the fix lane) have not seen this review. The revise is narrow: the snapshot is switched on by default for every `withStaffBrowser` and `withOrderEntryFixture` call (about 94 call sites, in CI too), it was compared both ways on two files, and it has one unguarded hazard that touches the money-posting guards. Fix item 1, supply the evidence in item 2, and this is an accept. The selector and the proposal are fine to land as they are.

## Silent defects

1. MEDIUM — a restored database carries transaction IDs from another cluster, and the product's posting guards compare stored transaction IDs with the current one. `test/helpers/postgres-snapshot.ts`, `installedSnapshot` (capture about lines 213-262, restore about lines 176-210).
   - The schema stores `xid8` values as proof that something happened in THIS transaction: `platform.record_creation_batches.writer_xid` (0070, "Including the top-level transaction ID in the FK prevents reuse of an older event"), `consumed_xact` on open-item, custody and move-approval grants (0076, 0108, 0119, 0183; checked with `g.consumed_xact IS DISTINCT FROM pg_current_xact_id()` in 0081, 0082, 0083, 0093), `record_writer_attempts.transaction_id xid8 PRIMARY KEY` (0105), `claimed_xact xid8 PRIMARY KEY` and `created_xact` (0146), 0152, 0165, 0174.
   - A snapshot is restored into a FRESH cluster whose transaction counter starts near 740, while the captured install consumed thousands of transactions (the record says one staff test runs 1.35 M statements). Every stored value is therefore a number the new cluster has not reached yet and will reach during the test.
   - Failing scenario: the captured install holds one row with `transaction_id = 5120` (or a grant with `consumed_xact = 5120`). In the restored database the test's own transaction number 5120 either dies on the primary key (a failure that appears only when restored, i.e. only for the second and later tests of a job) or, worse, satisfies a "consumed in this transaction" check against the stale row, so a posting-protection test passes for the wrong reason. Neither can happen on a real install.
   - I could not establish by reading whether the base install commits any such row before the capture point (rehearsals roll back; commit-mode writes do not). The helper does not check, the proof test compares rows as text (equal text, different meaning), and the record names "apply it to `composed-application-suite.ts` installs" as the next step, where seeded rows certainly exist.
   - Fix expected: in `capture()`, next to the existing database-settings bail-out, find every column of type `xid` or `xid8` (`pg_attribute` / `information_schema.columns`, `udt_name IN ('xid','xid8')`) and do not snapshot when any holds a non-null value; add the same assertion to `test/postgres/postgres-snapshot.test.ts` on the captured database; add an expected-red control that removes the bail-out and reds a test which captures after writing one such row. Report in the record how many such rows the two fixtures' capture points hold today (expected: zero).

2. MEDIUM (evidence owed, not a code change) — "identical test outcomes required (compare test counts before/after)" was met for two files (payables 7/7, staff-fresh-inflow 3/3) out of the files behind 26 + 68 call sites, and the default is ON. A restored test skips, inside its own process, everything the install did besides writing rows (events, counters, anything a test reads from the runtime object after install), and gets a `tenantId`/`environmentId` identical to every other restored test in the job. Failing scenario: a test that passes when it is the first in its file (real install) and behaves differently as the second (restore). Fix expected: run every file that calls either fixture once with `NORTH_STAR_DB_SNAPSHOTS=off` and once on (warm cache), and put the per-file pass/fail/skip counts in the record; or ship with the default OFF in CI (`NORTH_STAR_DB_SNAPSHOTS` opt-in) until that table exists. Also confirm no fixture or test keys a shared directory or external resource by tenant id.

Low (fix if cheap):
3. The key has no notion of time or environment. `snapshotKey` (about line 100) hashes files, image, label and caller inputs. A laptop keeps snapshots in `/tmp/north-star-db-snapshots` until reboot, so a restored install can be days old: any install-time row derived from the capture date (periods, "effective from", activation time) is then stale relative to the test's "now". Add the UTC date to the key (or refuse snapshots older than a day) and any environment variable the provider reads at install.
4. `INPUT_ROOTS` (about line 47) omits `apps/web/src/`, `scripts/` and root `package.json`, and `INPUT_FILE` admits only js/ts/sql/json/yaml. I found no install input outside them, but nothing proves it; a stale restore then gives a false green locally (CI is safe because every runner starts cold and installs once per key). Cheapest fix: hash every tracked and untracked non-ignored file outside `docs/` and `test/` except `test/helpers/`.
5. `EphemeralPostgresOptions` passed by the caller (`postgresOptions`) are not in the key. Harmless today (the restore lands in the caller's own cluster), say so in a comment.
6. `pruneSnapshots` can delete a snapshot another process is reading between its `complete` check and `readFile`: a rare loud ENOENT. Read both files first and treat ENOENT as a miss.
7. The proof test's fingerprint covers tables, schema and globals but not sequence positions; add `pg_sequences.last_value` to `fingerprint()`.
8. `scripts/affected-tests.mjs` can answer narrower than the truth, contrary to record claim 5: it falls back to ALL only when NO test reaches a changed file. A test that scans source as text through a path with no slash and no extension (`'packages'`, `join(root, 'apps', 'web', 'src')`) is invisible, so a product change selects its importers and misses ratchet/hygiene tests. It is advisory and not wired into CI, so this cannot let unverified code reach main; fix by always adding `test/architecture/**` to a narrowed answer and reword claim 5.

## Announce-themselves issues (one line each)

9. `docker exec -i ... pg_restore` / `pg_dump` on GitHub's Docker is unverified (record says so); if it fails, every staff and order-entry test reds at once.
10. On a miss `withOrderEntryFixture` now installs through `openComposedApplicationRuntime`, closes, captures, then `startComposedApplication` reopens: the old "start installs a fresh database" path is no longer what these 68 call sites exercise unless snapshots are off. The options are the same three the start path forwards, so the install is the same; keep one test on the old path (`NORTH_STAR_DB_SNAPSHOTS=off`) so it stays covered.
11. `scripts/dev/fake-docker.sh exec` now runs any binary under the PostgreSQL bin directory; dev only.
12. Snapshots (a whole installed database, about 15 MB each) sit in a predictable world-readable `/tmp` directory; test data only.

## Engineering-speed question (does this let less-verified code reach main?)

No CI job, budget, limit, time-out or review rule is changed; nothing is skipped by name; shard postgres-102 gains 150 s and stays under its 480 s bound. What does change: within one CI job, only the first test per (fixture, compiled application) runs the real migrate, stage, verify and activate; later ones restore it. The install and release verification still run at least once per job on the tested tree, so this is repetition removed, provided items 1 and 2 are closed. Until they are, it weakens what the later tests prove.

## Controls

- `dev-speed-1-restore-drops-a-grant`: genuine (the test reads globals itself, not through the helper's filter).
- `dev-speed-1-stale-snapshot-key`: genuine.
- Missing: a control for item 1, and one for the product-input digest (remove a root from `INPUT_ROOTS`, expect a key-change test to red).

## Tree-reuse proposal (for the orchestrator, not enabled)

Sound in outline (same tree, one green full run, workflow inside the tree). Before enabling, require: the reused run's actual `head_sha` (from the API, not its title or the dispatch's `merge_sha` input) to be the commit whose tree is compared; the run to be in this repository on a trusted event; and the age limit the document calls optional.

## Rulings the packet made

- Snapshot instead of `CREATE DATABASE ... TEMPLATE`: right, given one container per test.
- Selector not wired into the quick tier: right.
- Default ON everywhere: wrong until item 2 is supplied.
- Brief item (2a), compile each discovery/base application once per run with a content-addressed cache, was not built (listed as a follow-up); COMPILE-PERF-2 moved the fab and rental tests onto the step cache instead.
