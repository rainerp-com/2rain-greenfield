You are a BUILD lane for the 2rain greenfield ERP (repo rainerp-com/2rain-greenfield). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 2 of 2 (green full run 50924081973, batch 250). Next: rentals, repair and distribution from the same generic blocks.
BASE: git fetch origin --tags; create your branch packet/STORAGE-ON-1 from origin/packet/BATCH-250C at 82566b3d5, then merge origin/main (817c849c7 or newer) into it once (staff-signin.md conflicts: keep both meanings). Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: on 2026-12-21 the program moved back to https://github.com/rainerp-com/2rain-greenfield (arpabove/arp was flagged by GitHub). Push only there. Dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



CONTROLS: run red and restored in the sandbox only the controls you add; list all by name, the orchestrator runs them on GitHub in parallel. PostgreSQL files need ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu.

YOUR ID: STORAGE-ON-1. TOPIC: make storage reviews safe to be ON BY DEFAULT in the staff deployment, so an owner's added field that needs a database change goes live without the hosting company switching anything on. Critical: module storage materializer, go-live, migrations. The review BATCH-250C round 3 below, section 6 "Smallest set of work" and N1, is the work list; read also docs/execution/packets/BATCH-250C.md and STORAGE-RETIRE-2.md.
DO, in this order, one commit or more each:
 1. N1: in the catalog check, what an accounted preparation has not yet applied (checks, foreign keys, indexes, folded columns, the earlier search key) is optional for EVERY live root, in the preparation and in the final check inside a go-live. Something that IS applied and wrong must still be refused. Prove both scenarios A and B with a two-company test on the staff path.
 2. What a failed go-live left on a column that no live design names is accepted; refuse or number only a design that names that column with other rules, as FIELD-ID-CHOICE already does. Backfills and rules on live columns stay refused as now. Never drop a column or any data.
 3. Failed and lapsed upgrades are settled as staff reviews are, or stop blocking; never one that is live, going live or can still go live.
 4. One lock timeout at the start of a preparation; a busy table is a wait, never a refusal.
 5. N2, N3, N5: true sentences for the owner (an overtaken change without storage must not say "the staff worker makes it live" for ever; say the way out where there is one).
 6. Measure the check with about 100 past go-lives and put the numbers in the record. If it is slow, say so; do not hide it.
 7. Only when 1-6 are green: flip the default as BATCH-250C.md's last paragraph describes, in its own last commit, so the orchestrator can leave it out.
STOP and say why if any step would let a design go live over a table whose rules differ from what it declares, or would need a table grant or a role grant. If 1 needs a design choice you cannot settle from the code, write the options in the record and stop there.
Migration: take the next free number after 250C's; provisional. Every claim about lost, hidden or wrongly accepted data gets an expected-red control.

===== REVIEW BATCH-250C round 3 =====
Verdict: ACCEPT

# BATCH-250C — review round 3 of `82566b3d5` (tip of packet/BATCH-250C)

Read-only (`git show/diff/grep/merge-tree`). **I ran no test, control, container or typecheck.** Everything below is
by reading. *Traced* = followed line by line; *inferred* = one link not read. Merge-base with BATCH-250 is `684cb5e83`.

Short names, all at the subject: `mat` = `packages/postgres-provider/src/module-storage-materializer.ts`, `cs` =
`customization-service.ts`, `ras` = `release-activation-service.ts`, `sfp` = `staff-field-preview.ts` (same folder),
`0219` = `db/migrations/0219_staff_settle_failed_go_live.sql`.

ACCEPT means: the code is sound to join with storage reviews off by default. It does **not** mean the "no" list is
complete. N1 and N2 are corrections to that list and to the operations page. Make them at the join, because
`docs/operations/staff-signin.md:42` uses that list as the condition for switching storage reviews on.

## Blocking defects

None. I looked for lost or wrong data, a permission hole, a wrongly settled review and a switch after a settle.
The remaining ways I found are narrow, inherited, or only reachable with storage reviews on (N1 to N6).

## 1. Are D1, D2, D3 closed?

**D1: closed (traced).**
- `loadFailedAttemptObjects` (`mat:4869`) collects, for every company, the physical names of every in-attempt step
  that is not `addColumn`, plus every column with a backfill checkpoint, for releases that are neither a live root, nor
  ever active, nor the release being prepared.
- `buildInertCatalog` refuses to add such a name to `accepted` in its one `add` function (`mat:5318-5337`), so the
  merged path and the "plan alone" path are both covered. `leftByUnreadablePlan` excludes them too (`mat:5118`).
- I checked every in-attempt kind (`compiler/src/storage.ts:3323-3455`): check, foreign key, index, trigger, function check.
  Each is located by the same physical name the catalog key ends in, so the last-segment comparison matches.
- STARTED, the DDL and APPLIED are one transaction (`mat:680-733`), and no index is built CONCURRENTLY. A crash cannot
  leave a changed table without its step row. Backfill is the one exception, and the checkpoint covers it.
- A name a live root claims is still compared with that root. The only wider shape another retired plan can then
  explain is a choice check with extra options, which refuses no write.
- One ordering can still account a failure as harmless for a short time: N4.

**D2: closed for changes that have storage (traced).** Notice for 7 days whatever the fence (`sfp:280-291`), "closed"
read from the row's fixed sentence, author's line `NOT_LIVE` (`cs:4240-4274`), and the page stops waiting. The three
sentences in `sfp:227` equal the three in 0219 byte for byte. Two gaps remain: N3 and N5.

**D3: closed (traced).** `generationStillReady` (`ras:2083`) runs after the pointer `FOR UPDATE` in a READ COMMITTED
transaction (`ras:691`, `ras:2726`), so it sees a settle that committed while it waited. The settle holds the pointer
`FOR SHARE`, so nothing can expire the generation between that read and the swap. The other order was closed in round 1.
The function returns true when no receipt row exists. That is only the no-storage case, because `readiness_valid`
already requires the generation for a storage change.

## 2. Wrong settle, wrong company, or an owner's data

- **Live or going live:** no. A receipt, a SWAPPED or AMBIGUOUS outcome, a history row or the live pointer each stops it
  (`0219:50-74`), and the pointer lock orders it against a switch.
- **Could still go live:** the staff worker never re-runs what it settles; its discovery query excludes the same cases.
  An **operator** could, after a give-up. That way out is now gone: N2.
- **Another company:** no. Both functions compare both ids with the session scope; an unset scope changes nothing.
- **Owner's data:** no DROP, retype, DELETE or swap in the diff. A check or unique index left on a column no live design
  writes sees only NULLs and refuses nothing. D5 only refuses a preparation.

## 3. Migration 0219

- Functions only: no table, no data change, no backfill. Safe on an existing database. Old failed reviews are settled at
  16 per worker pass.
- One new helper: invoker rights, fixed `search_path`, revoked from PUBLIC, granted to nobody. The three replaced
  functions keep signature, `SECURITY DEFINER` and `search_path`, so 0207's grants stand. No GRANT in the file.
- The live-root reader is 0218's body plus one clause (I compared them mechanically). The release function is 0218's body
  plus the scope guard, the pointer lock, the failed branch and the give-up row, with `updated_at` kept.
- packet/BATCH-250 (`a8842d688`) adds no migration. UNIT-STOCK-1 (`39dfbc109`) and OWNER-APPROVER-1 (`8914ddf65`) replace
  **none** of these functions. All three packets use the number 0219.

## 4. Locks

- Order is pointer, request row, generation row. The attempt holds the generation row only in short transactions and
  never waits on the pointer exclusively. No cycle found.
- The settle's waits are bounded at 5 s each and the error is caught per request (`cs:4336-4352`). 55P03 and
  MIGRATION_LOCK_TIMEOUT are WAIT on both paths and spend no attempt.
- Still unbounded, and in the record: ALTERs in a preparation other than convergence (its item 4).

## 5. Tests and controls

- All 24 controls name text that occurs exactly once at the subject, and still once after a trial merge with each of the
  three other branches (checked by script). By reading, each removes the protection it claims. That they went red is
  the lane's word.
- **Recovery test:** not weakened. It forges a stale approval and later undoes it. A real pass now closes such an approval
  for good, so the test marks the storage released while the forgery lasts. Every assertion is unchanged. That a real
  stale approval is closed is asserted in `staff-settle-failed-go-live` instead.
- **Cut-backfill test:** not weakened. The changed test is the new D1(e) one, never reviewed before. With Memo the shared search key would also
  differ and refuse by itself, which would hide a broken D1. Gate isolates the question.
- `sibling-generation-never-accounts` gained an assertion. No limit was raised; shard numbers and one estimate moved.
- Not covered: a settle landing between two steps of a running attempt (N4), and any storage review with another company's
  review still pending (N1).

## 6. "Ready to switch on by default: no, because"

"No" is right. The list is **not complete**, and three entries are inexact.

**Missing**
- **Another company's undecided change blocks everybody (N1).** The most ordinary blocker, and not on the list.
- A failed **upgrade** that tightened a table and got a final outcome is never settled. Its leftovers refuse every company, not only its own,
  and are **not** named, because only PREPARED and EXPIRED generations are read for naming (`mat:4621`).

**Inexact**
- Item 1 "until an operator acts": a later design with the same field and the same rules is accepted (the lane's own D1(b)
  test), and once live it claims the leftovers. The owner has a way out that nobody tells them (N5).
- Item 5: `loadInFlightTables` reads one row per past go-live but skips ever-active releases before loading a plan
  (`mat:5040`). The cost is still unmeasured, but it does not read every plan.
- Item 6: FIELD-ID-CHOICE-1 is already merged here and gives a single field or record type a number. Only line tables,
  links, options and multi-part changes are still refused.

**Smallest set of work to switch it on for an owner**
1. In the catalog check, treat what an accounted preparation has **not yet applied** as optional, for every root and not
   only the change being prepared: checks, foreign keys, indexes, folded columns and the earlier search key. Closes N1.
2. Accept what a failed go-live left on a column that no live design names. Refuse only a design that names that column
   with other rules, or give it the next number as FIELD-ID-CHOICE already does. This turns item 1 from "every company
   stops until an operator" into "one label is taken". Leave backfills and rules on live columns as they are.
3. Settle failed and lapsed upgrades as staff reviews are settled, or let them stop blocking (item 2).
4. One `lock_timeout` at the start of a preparation (item 4).
5. A two-company test on the staff path, a measurement with about 100 past go-lives, and green full CI.

Items 3, 6 and 7 can wait, given true sentences on the page.

## Non-blocking notes

**N1 (MEDIUM with storage reviews on; inherited; traced). One company's undecided storage review refuses every other
company's storage change.** A prepared review is a live root. The check then expects its choice check, index or search key,
which exist only after its go-live. The "still pending" allowance covers only the change being prepared
(`mat:496-520`, `mat:3876-3900`), and the final check inside a go-live has no allowance at all (`mat:738-750`).
- Scenario A: company A sends a choice field on Location and nobody decides for a day. Company B sends any storage change:
  STORAGE_REFUSED, "give the field another label", which does not help.
- Scenario B: company B's plain number field is already approved when A's choice field is prepared. B's go-live fails with
  "missing managed constraint", is given up after five tries, and this packet then closes it for good.
- A lapsed or undecided **upgrade** stays such a root without limit, because nothing expires it.
- No test covers this. The control `settled-go-live-no-root` relies on the same mechanism inside one company.
Add it to the list now; fix it before the switch.

**N2 (LOW, doc now untrue; traced).** `docs/operations/staff-signin.md:140` says that after a give-up "an operator can still
run `staff activate <attempt-id>`". For a storage change the same worker pass now expires the generation, and
`loadGeneration` (`mat:8100`) refuses it. The next sentences ("Send the change for review again", "until another change goes
live") contradict D2 as well. Correct all three.

**N3 (LOW, live today with the default setting; traced).** A change **without** storage is never settled
(`generation_id IS NOT NULL`, `0219:252`). Two role changes approved on one base: one goes live, the other never will. No
notice is written, and its author reads "Approved. The staff worker makes it live" for ever. Not made by this packet, but
D2's promise covers only storage changes. File it by name.

**N4 (LOW, narrow; traced).** A step checks the approval, not the generation's state. If a give-up exists while another
runner is inside the attempt (an operator following the page in N2, or a second worker), the settle can expire the
generation between two steps. A storage check in that gap sees no in-attempt step and accounts the release as harmless; the
next step then adds its index. The check after that names it. Fix: let the settle try the generation's advisory lock
(`mat:8033`) and skip if it is held. The 0219 comment says steps are "read later" and does not mention this gap.

**N5 (LOW).** "Make some difference in it (for example its label)" (`component-registry.ts:7225`) is the wrong advice after
a go-live that tightened a table: another label leaves the old check unexplained and is refused, while the same label and
options with another difference is accepted. D5's sentence has the same fault: "give the field another label" is also
refused, because the backfilled column stays unaccounted (the lane's own D1(e) test shows it). No drafter emits a backfill.

**N6 (LOW).** The backfill checkpoint is written even when a batch changed no row, so D5 can say "already wrote its default
value" when it wrote none. It fails closed.

**Could not verify by reading:** that any test or control ran as the record says; the schema snapshot against a real
cluster; the cost of the added reads; full CI. Subtest 13 of `release-activation` never ran in the lane.

## Join notes for batch 251

1. **Three packets own 0219.** This one must stay after 0218. Renumber two of the three. If this one moves: the control
   entries that name the file (BATCH-250C, STORAGE-RETIRE-2, BUILDER-PENDING-1), the "0219" inside a function body
   (which changes the snapshot), comments in tests and in `sfp`, and the record-claim. Snapshot last, on en_US.UTF-8.
2. **BATCH-250 has moved** to `a8842d688`. The only conflict is `docs/operations/staff-signin.md`: take BATCH-250's sentence
   that a later type gets a numbered ID, and keep this packet's added sentences after it. Fix N2 in the same edit.
3. UNIT-STOCK-1 conflicts only in `CLASSIFIED` (`expected-red-live-target.test.ts`): regenerate, do not add up.
   OWNER-APPROVER-1 merges without a conflict. The snapshot merges as text in all of them: regenerate it.
4. Shard `postgres-180` reaches an estimated 948 s with UNIT-STOCK-1 and 908 s with OWNER-APPROVER-1, before both.
   Run the shard packer after the last merge.
5. Update the record: the two missing list items, the three inexact ones, and the BATCH-250 head. It is at exactly 80 lines,
   so something must be cut.
6. `module-storage-retire-harness.ts` merges without a conflict but both sides changed `withHarness` (fault hooks here, a
   volume option there). Run `module-storage-in-flight-guard` and `module-storage-retired-cost-first-party` after the join.
7. First full CI for this packet: watch `staff-closed-go-live-notice`, `staff-settle-failed-go-live`,
   `staff-owner-activation-recovery` and `release-activation` (subtest 13).
