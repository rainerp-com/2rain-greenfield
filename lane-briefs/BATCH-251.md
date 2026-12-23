You are a BUILD lane for the 2rain greenfield ERP (repo rainerp-com/2rain-greenfield). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 2 of 2 (green full run 50924081973, batch 250). Next: rentals, repair and distribution from the same generic blocks.
BASE: git fetch origin --tags; create your branch packet/BATCH-251 from origin/main if it contains 70ebc7e3e (batch 250), else from origin/packet/BATCH-250L (the same content, in the merge queue now). If main gains the batch 250 merge later, merge main once before your final gates. Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: on 2026-12-21 the program moved back to https://github.com/rainerp-com/2rain-greenfield (arpabove/arp was flagged by GitHub). Push only there. Dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: BATCH-251. TOPIC: INTEGRATOR LANE. Join accepted pieces onto batch 250 by meaning, never by taking one side blindly. You write no new feature beyond the join conditions below.

MERGE, one merge commit each (never rebase or squash), exactly these commits, in this order:
 1. BATCH-250C 82566b3d5
 2. CONTROLS-249-REPAIR f83375368
 3. LABOUR-COST-2 f82fbae0a
 4. BILLING-MANY-1 da2f01dce
 5. UNIT-STOCK-1 39dfbc109
A sixth piece, OWNER-APPROVER-1, is still in a fix lane: do NOT merge it. Leave it room: a later short lane adds it, with the next free migration number and shards after yours.
After each merge check that git did not silently take two migrations with one number, two uses of one shard, one reader rung for two meanings, or a stale count. 250C can merge with no conflict and still be wrong.
Migrations: 250C's comes right after 0218 of batch 250, then the others in merge order. Use the renumber-migrations script; re-point every control, claim, comment and test that names the old file.
Push after every merge.

JOIN CONDITIONS (all binding; the reviews at the end explain them):
General: migrations 0219 are claimed by 250C, UNIT-STOCK-1, OWNER-APPROVER-1, and 0218 by LABOUR-COST-2: renumber with renumber-migrations, re-point controls, claims, comments. Shards 171, 173, 180, 181 are claimed twice and merge WITHOUT a conflict: repack. Rungs: 142 is claimed by LABOUR-COST-2 and UNIT-STOCK-1 (check), surface 119 by BILLING-MANY-1. Recount CLASSIFIED, tenant manifest. Snapshot: never from an en_US sandbox (it swaps attest_booking_approval): evidence.yml mode=snapshots, dispatched by the orchestrator.
Controls: the lane does not run them in the sandbox; it lists names, the orchestrator runs them on GitHub from the batch branch (zone data).
- CONTROLS-249-REPAIR: record needs line 4 CI tier.
- LABOUR-COST-2: J1 = strip labourCost in both journalReadBack calls AND the journal's opening write, with a control on the opening write; tests that an AI employee and a person's assistant cannot add rates; rerun page budgets.
- BILLING-MANY-1 (r3 ACCEPT): RULED, before landing: N4, coverage known only for plans in the drafting group (`group.map((g) => g.plan.id)`), with the PostgreSQL case (plan A billed, rolled back, new version of A without time bound with no invoice, time plan B bound: refused) ; N1 record sentence (an edited old draft cannot be issued or voided: the way out is to roll back and bind the old plan again); N5 record: single-binding action text changed too. Test one case of a by-name-only record type with a second binding. Drop the lane's (tz) rule: zone data is in the batch.
- Follow-ups: billing N2 (a rolled-back fee blocks later time charges until voided or bound again), N3 (zero or mixed quantities are raw errors with several bindings).
- UNIT-STOCK-1 (r3 ACCEPT at 7df0f75e6; 39dfbc109 changes only the record): correct the record's "no other path locks an item, then such a record": creating a record that links to both does (module-runtime-interpreter.ts:9313-9331), rolled back whole; add `infinity` and `epoch` to the bad-time test. Shards to 182/183. CLASSIFIED 1519 with 250C before the other pieces: recount.
- BATCH-250C (r3 ACCEPT at 82566b3d5; storage reviews STAY OFF by default): its migration stays after 0218. staff-signin.md is the one conflict with batch 250; in the same edit fix N2 (line 140: `staff activate` after a give-up no longer works for storage changes). Correct the record's "Ready to switch on: no" list as reviews/BATCH-250C.r3.md says (add N1 and the unnamed tightened upgrade; items 1, 5, 6 inexact). Shard postgres-180 reaches ~948 s with UNIT-STOCK-1: repack after the LAST merge.
- Follow-up packet STORAGE-ON-1 (switch storage reviews on by default): the five steps in BATCH-250C.r3.md answer 6, including N1 (one company's undecided storage review fails every other company's) and a two-company staff test. N3 (live today): an overtaken approved change without storage says "the staff worker makes it live" for ever.

CONTROLS: do NOT run whole manifests in the sandbox (14 minutes each). Run red and restored only the controls you add. List every other control whose file you changed or re-pointed, or whose mutated file more than one piece changed, by name in the final message and the record: the orchestrator runs them on GitHub.
SNAPSHOT: db/schema.snapshot.json must keep main's entry order (C.UTF-8 cluster). Regenerate on such a cluster, then compare entry by entry with batch 250's: only the joined pieces' objects may differ. Say in the final message that the orchestrator should confirm it with evidence mode=snapshots.
STORAGE REVIEWS stay off by default. Do not flip that setting.

RUN on the merged tree, at most two PostgreSQL files at a time, with ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu: every PostgreSQL file any of the five pieces adds or touches, from-blank-purchase, from-blank-sale, combined-business-rental, the page budget tests. Typecheck, `tsc -p tsconfig.build.json --noEmit`, eslint and prettier on touched files, test:unit, test:compiler, the architecture tests, regen-shared --check, pack-postgres-shards --check, expected-red validate, check:schema.
RECORD: docs/execution/packets/BATCH-251.md (80 lines at most; line 4 `CI tier: pending full`); name each merge, each conflict resolved by meaning, each join condition and where it is done, and what was not run.
FINAL MESSAGE as above, plus every conflict where both sides changed the same behaviour.

===== REVIEW BATCH-250C.r3 =====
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


===== REVIEW CONTROLS-249-REPAIR =====
Verdict: ACCEPT (read by the orchestrator, not the writer; f83375368; evidence only, no production change)
- g12: the three preview counts keep their values and messages, now asserted after the UI-GAPS-1 subtest. Nothing removed.
- posting-rule and request-keys: the undeclared second kills are now declared with their exact messages.
- committed-sale: the mutation removes both guards (record state, unfinished journal) only where the state refuses. Consequence, stated by the lane: no control removes the journal refusal alone (surface-composition.ts "if (started)"). Follow-up, not blocking.
Join notes: the record has no "CI tier:" on line 4 (add it); no record-claim block (check with queue-record-check.sh). Not verified by me: the four red runs, reported by the lane.


===== REVIEW LABOUR-COST-2.r2 =====
Verdict: ACCEPT

LABOUR-COST-2, Critical review round 2, commit `f82fbae0af5d780e83104de57b95c8fef228e2e4`, mainly `ee0f93c99..f82fbae0a`. Independent; I wrote none of it. Read only: `git show`, `git diff`, `git grep`, and one in-memory `git merge-tree` against `packet/BATCH-250` `fd8e749ff`. No test, control, typecheck or container was run. "Closed" means traced in code. "0218" is `db/migrations/0218_labour_rate_lines.sql`; "SC" is `apps/web/src/surface-composition.ts`.

ACCEPT carries one condition for the join: J1 below. The merge conflicts on exactly the lines that keep labour out of the Task journal, and the wrong resolution leaves all 16 controls green.

## Blocking defects

None that I can show with a release an owner can build today. N1 came closest. The written claim is wider than the code, but I found no reachable way to trigger it.

## Non-blocking notes

**N1 (fix at the join). The Task journal's opening write still stores labour.**
- Fix round 1 strips `labourCost` only from what each step produced (`journalReadBack`, SC:5569, used at SC:4807 and SC:4858).
- The same journal is opened with `frame.reviewed.record: current.data.record` (SC ~4576). That is the record page's own get result, which carries `labourCost` for a rate holder (`ledger-cost-object-read.ts:40-51`). `reviewed.selected` and `selections` are stored whole too.
- So "the amount is never written anywhere, a Task's journal included" (claim 2), the "Task journals" row, the comment at SC:5565 ("a labour figure is never written down") and the claim of `lc2-journal-labour` hold for step results only. The control tests the helper, not the journal.
- Why it does not block: a journal is written only when a Task has more than one run (SC:4539-4543). `declareLabourCost` accepts only owner-built types (`declare-labour-cost.ts:113`), and every Task I found Customize writing on such a type has one step and no per-row step (labour cost, time clock, work log, booking, lifecycle, generation, billing, stock; there is no `each`/`perRow` in `packages/customization/src`). A hand-written release, or the first Customize kind that writes a two-step Task, triggers it.
- Who could see it then: only the person who started the Task gets the frame back (0214 `task_journal_claim`), but it would survive losing the rate read, and 0214's header says backups keep erased rows.
- Fix: pass `reviewed.record`, `selected`, `selections` and `rows` through the same helper, and assert on the frame given to `taskJournal.open`.

**N2. Human-only holds, but nothing tests it.**
- SQL refuses any actor kind other than HUMAN (0218 `labour_rate_apply`, `timeClock.humanOnly`). An AI employee is always issued as AGENT (`serving-gateways.ts` ~1001), and the 0156 `ai_attribution_guard` blocks a false label.
- A person's own in-app assistant runs as that person, kind HUMAN, channel AGENT (`session.ts` ~2665, `serving-gateways.ts` ~1011), so this rule does not stop it. What stops it is indirect: the compiled contract lists `expectedRevision` (`projections.ts` ~3773-3782), the assistant therefore sends it, and the time executor refuses any input that has it (`postgres-provider/src/time-clock.ts`, `prepareAuthorization`). If that shape changes, the assistant could add a rate after the person says yes on the plan card.
- If "human-only" must also cover the assistant, refuse channel AGENT in the writer. Either way add a test; only the sentence for the code is tested today.

**N3. The Pay rates list is loaded on every record page, not on the click.** `loadPayRates` runs in `loadSurfaceComposition` for each view and Task response, and every rate of the company is in the HTML inside a closed `<details>`. Only a holder gets it, but there is no limit or paging, and each line does two lateral lookups. A company with thousands of lines pays that on every page. "Opened by a click" is true for the eye only.

**N4. Control gaps.** Nothing tests a person holding the read but not the add permission. `lc2-unknown-currency` leaves the foreign key in place, so it proves the refusal's wording, not that a wrong currency could become a figure. `lc2-report-reads-rates` proves table grants, not a report run. Two concurrent corrections are not tested (by reading, correct; see 3).

**N5. Small.** The list prints at least 2 decimals whatever the currency (cosmetic). A failed list read shows "Pay rates could not be read" to someone who may not hold the read; no figure, but it says the section exists.

## Answers

**1. Can a rate or amount leak? No route found to another person.**
- Both reads take the permission and block from the release's Add a pay rate, not from the request (0218 `labour_rate_binding`), and share one gate, `labour_rates_readable`. The list reads the company from the record itself and also needs the record read. Holding the read only in another company gives NULL. Labour also needs the read in the company of every entry.
- Withheld is one constant with no count. `missing` and `running` go to holders only.
- Writer refusals are fixed codes. The event, change document and result carry line ID and date only. Receipts digest the input without the rate, so the round 1 digest issue is closed. A retry compares the rate with the stored line only after all three permission checks, only for the same person, input and release: no use as a guessing tool.
- The table is granted to no role; row-level security is enabled and forced. All three SECURITY DEFINER functions pin `search_path` and time zone and are revoked from PUBLIC. `labour_rates_for_record` and `labour_rate_apply` go to `north_star_runtime` only, `labour_cost_for_record` to `north_star_module_runtime` only. Helpers are granted to nobody.
- The AI's record view keeps ID, archived flag and values (`compactRecord`). Task input suggestions come only from the stock setup, bank, intercompany and fixed-asset reviews, so a typed rate is not offered to anyone later. Record pages are sent `no-store`.

**2. AI employees.** Reading needs the AI's own grant and its human's, in that company, with a live issuance; tested both ways for the list and for labour. Adding: refused, see N2.

**3. Order and valuation.** "Appended last wins" is true. The writer takes a per-person lock (block, company, person type, person) before the INSERT that draws the sequence, and holds it to commit; it refuses any isolation other than read committed. The in-force lookup uses the same key.
- Corrections, later dates and missing rates: right. Entries use the work day frozen at clock-in, so a shift over midnight keeps its start day.
- Each currency is summed exactly and rounded once to its own `minor_unit`; currencies are never added together. Only CAD, EUR and USD exist, so 0 or 3 decimals is right by reading and untested on PostgreSQL.
- Running clocks are counted and said. Voided entries do not exist yet (0133 allows open and closed); the filter is ready for them.

**4. Migration.** A statement trigger refuses update, delete and truncate for every caller, as on the other time tables; a superuser can disable it. Tenant policy, foreign keys (person, currency, deferred invocation) and the manifest row (315) are right. It only creates objects, so it is safe on an existing database. The snapshot's columns, constraints, indexes, policy, trigger, grants and functions for these objects agree with the file. Body text was not compared byte for byte.

**5. Controls.** The 16 entries match text in the commit and each would break what it names, with the limits in N1 and N4. `lc2-viewer-without-permission` now breaks the shared gate and fails on a job worth 30.00, as round 1 asked. No existing test was weakened or deleted; the only lines removed are this packet's own, replaced by stricter ones. That all 16 ran red is the writer's statement.

**6. Generic.** Yes. One schema serves the form and the AI drafter. No industry words in runtime code beyond examples in the drafter guidance ("a job, an order or a project"). The person list now offers only the type sign-ins link to.

Round 1 items: F1, L1-L5, L7, L9-L13 are done as described; L6 is half done (N1); L8 and work-type rates are listed as follow-ups.

## Join notes

- **J1 (do not miss).** SC conflicts at both `journalReadBack` calls, because BATCH-250 replaced `taskJournal.done(...)` with `pendingDone = { run, produced: readBack as unknown as ImmutableJsonValue }` (BATCH-250 lines ~4865 and ~4915). Taking BATCH-250's side drops the helper silently: the control tests only the function and stays green. Wrap both `produced` values, and wrap the frame's `reviewed` record at ~4695 (N1).
- **Migration number.** 0218 is taken by `0218_storage_ever_active_releases`; BATCH-250's record gives 0219 and up to BATCH-250C. Use `scripts/renumber-migrations.mjs`. Then check the 11 `file` paths in `test/evidence/LABOUR-COST-2.expected-red.json`, the bare "(0218)" in `packages/canonical-model/src/capability-inserts.ts:94` (the script lists bare numbers, it does not rewrite them) and the record. Keep it after 0216 and 0217.
- **Rung 142.** Free on BATCH-250 (its highest is 141). If it moves, fix the comment at `packages/canonical-model/src/time-clock.ts:88` by hand.
- **Shard 173.** Taken: BATCH-250 uses it for `staff-same-label-other-type` and goes up to 179. Change line 1 of `test/postgres/labour-cost.test.ts`, then repack and run `regen-shared`.
- **Conflicts in the trial merge:** `ci.yml`, SC, `package.json`, `run-matrix.sh`, `expected-red-live-target.test.ts`, `repository-hygiene.test.ts`, `reachability-producers.ts`. `CLASSIFIED` should be 1502 + 11 = 1513; recount it. Keep both sides of the unit-test lists.
- **Merges without a conflict, still check:** `db/schema.snapshot.json` (regenerate after renumbering) and the manifest count (BATCH-250 has 314 tables, so 315).
- **Functions.** No function is replaced by both branches. This migration only creates new ones; BATCH-250 replaces `module_storage_read_kernel_live_roots` and `staff_review_generation_released`, and changes the Task journal functions inside 0214.
- **Page reads.** This adds one statement to every cost-object record get, even for types with no pay rates, and one list read on types with them. Run BATCH-250's page statement budget and page-speed tests on the joined tree.
- Rerun on the joined tree: `labour-cost`, `time-clock`, the Task journal tests, `permission-by-name`, `by-name-narrows-holders`, tenant completeness, and the 16 controls.

## Could not verify by reading

- Any test or control result, full CI, `check:schema`, a real browser run.
- Whether the deployed PostgreSQL or a proxy logs statement parameters; the rate is passed as one when it is added.
- A currency without 2 decimals on PostgreSQL, and two corrections entered at the same moment.
- The joined tree itself: BATCH-250 and BATCH-250C may still move.


===== REVIEW BILLING-MANY-1.r3 =====
Verdict: ACCEPT

BILLING-MANY-1, Critical review round 3, commit da2f01dceae709c98a12f523aedff5cae8c8e789 (diff e9d6df7bf..da2f01dce, against the rulings in briefs/BILLING-MANY-1-fix2.md).
Read-only: git show / diff / grep / merge-tree. Nothing was run; results of runs are the lane's words. No blocking defect.

# The seven checks

1. B1: closed on every ordinary route; one contrived route is still open (N4).
   - `billing-generate.ts:438-444`: a plan is known only when its bindings read the same evidence query as the plans being drafted. `unknownCoveragePlans` then throws a refusal with a sentence (:93-99, :551-554). It passes unchanged through `bindingRefused` and is worded for one binding too.
   - Rollback, then another time plan: refused, issued or only drafted. The PostgreSQL test uses the product's own draft, approve, activate and rollback, so the edge I could not prove in round 2 is now exercised.
   - Rollback, then the same plan bound again: same plan ID, coverage reused, only a difference drafts. The same plan ID in a new version whose charge or dates do not match: refused `billing.issuedChargesUnmatched` (`quote.ts:1050`).
   - Plan absent from the release: refused, as before. There is no "retire a plan" step in the product.
   - Plan bound to another record type instead: its evidence query is the other type's, so it is unknown here and refuses.
   - The other direction (billed under the new plan, rolled back, old one bound again): refuses the same way.
   - Way out: void releases every line on that invoice, for all bindings (0082:150-152). Until ALL old invoices of the record are voided Generate keeps refusing, so a half-done way out cannot double bill. Then the new plan starts from the agreed start with empty coverage: billed once, and pressed twice in the test. No charge is lost, provided every charge has a bound plan.
   - Limits of the way out: notes N1 and N2.
2. B2: closed. `billedTwiceProblem` (`billing-binding.ts:235`) has no slot input any more; apply and the drafter both refuse, and both slots are tested. The no-hand-over error has its own text in the domain (`service-use.ts:165-168`) and its own sentence. The PostgreSQL case covers never handed over (nothing drafted) and handed over and back (both drafted once).
3. N1: refuses nothing a published app could have had. Main allows one binding per record type, so no published app has two. The check runs only when a second plan is bound, not in the compiler, so existing releases and replays are untouched. Including one-off fees is a fair reading of ADR-0083, and the sentence gives the way on (its own ID).
4. N4: right way round. Worded now: every `BillingReviewRefusal`, a denied quote, the two coded refusals, and exactly the messages listed in `REASONS`. I matched each listed domain message to its throw. A lost connection, a pool timeout and database errors pass unchanged. Cost: note N3.
5. Tests changed in meaning: the two-slot case (ruled), its line in the double-billing check, L13b's sentence, and L13c's extra fee, which got its own ID. The record names all four. The fixture's action description changed with N6. I found no other weakened assertion.
6. New controls: both genuine. `bm1-rolled-back-plan-known` restores the old behaviour exactly and dies on the drafted money first ("a second invoice of 210.00"), not on wording. `bm1-fee-billed-twice` disables only the fee rule, for apply and drafter. All 116 anchors on the touched files match exactly once.
7. Newly broken: nothing blocking. See N1 to N5.

# Non-blocking notes

- N1. The stated way out fails for an old DRAFT whose record was edited since. Issue refuses `openItem.lineSourceChanged` (the source revision moved), so it can never be voided; Generate refuses because of the draft; each message sends the person to the other. Archiving the draft does not release its lines. Exit: roll back the new binding and bind the old plan again, which works only while the new binding is the latest change; otherwise bill that record by hand. Loud, nothing wrong is billed, and it needs a rollback with open drafts plus an edit. Follow-up: let Generate withdraw unissued lines of a plan no longer bound. Until then the record's "way out" sentence should say "unless the record changed since".
- N2. The ruling also catches a rolled-back FEE. Time stays bound, the fee binding is rolled back: every record with a live fee line refuses its later time charges until that invoice is voided (hard once it is paid) or the fee plan is bound again. Loud, and it follows from the ruling, but the sentence's "could charge the same thing twice" is not true there. Binding the fee plan again is the easy exit; the sentence could offer it.
- N3. Some real answers are now raw errors when there are several bindings, as they always were with one: quantity zero ("Empty billing quantity"), hand-over legs with different quantities, a service past the calendar limit. Nothing is drafted. Before, they named the plan with an empty reason. Worth adding zero quantity and mixed quantities to `REASONS`.
- N4. One contrived double bill is left: roll back plan A; add a version of A, same ID, WITHOUT time; bind it with no invoice; bind time plan B. A counts as bound, B's time is accepted, and A is not in Generate's group, so its old time charges are not checked. Using the group's own plan IDs as the known set (`group.map`) closes it in one line. Traced by reading, not run: `boundPlans` (`billing-generate.ts:438-444`) counts quote-only bindings, `billedTwiceProblem` compares only the newly bound version's components, and only the group's own plans are quoted against their coverage. This IS a wrong amount, so check 1 is not met on every constructible route. I do not block because the code does what the B1 ruling says and it takes four deliberate steps that reuse an ID for different work; the coordinator may rule otherwise. I recommend the one-line change before landing, with a test.
- N5. N6 changed the action description on SINGLE bindings too ("onto a draft"), so a release rebuilt from its changes no longer has main's bytes for that text. Published releases keep theirs. Round 1's "single-binding releases keep their exact bytes" no longer holds for this one string; the record should say so.

# Not verified
All test, control and gate results; the time-zone statement; the three architecture failures said to be the same on main.

# Join notes (changes since round 2)
- Shard 171 is TAKEN in packet/BATCH-250 (three tests; its shards run to 179). Move this packet's three PostgreSQL files to a free shard and regenerate.
- `scripts/run-matrix.sh` is a ninth file changed by both. The trial merge now conflicts in four: `ci.yml`, `package.json`, `scripts/run-matrix.sh`, `test/helpers/reachability-producers.ts`. All are generated lists: use `regen-shared`.
- Text that must land together: "charges onto a draft" in `apply/billing-binding.ts` and `test/helpers/billing-drafts-fixture.ts`; BATCH-250 still has "onto a new" in both and does not edit them, so they merge cleanly.
- `logistics-discovery` L13b's expected sentence changed again.
- Unchanged from round 2: surface rung 119 is free; test one case of `byNameOnly` copied onto a new binding's grants; re-run the PostgreSQL files and the two re-pointed controls on the joined tree with BATCH-250's zone data; no migration; do not retire G10.


===== REVIEW UNIT-STOCK-1.r3 =====
Verdict: ACCEPT

Round 3, by reading only: the fix round 2 repairs, 6aece1ce3..7df0f75e6 (code 3f4e2db14). While I read, the branch moved to 39dfbc109, which changes only the packet record; I read that too. Line numbers are at 39dfbc109.

## Blocking defects

None.

## 1. B1 (stated time): closed

- `atMillisecond` (`booking-capability-executor.ts:472`) only drops digits 4 to 6 of a fraction that is followed directly by `Z` or `+HH:MM` at the very end. It changes no other character, so text the engine's pattern refuses is still refused after the cut: no zone, date only, seven or more digits, lower-case z, trailing newline. A valid time stays valid and loses less than a millisecond.
- The engine reads the same cut text. The command is cut before the approval is attested (`:592-595`), so the grant, the booking and the stock subject agree, and a retry cuts to the same bytes.
- Stock gets its instant from PostgreSQL's own `::timestamptz` (`:761-779`), as `booking_effective_instant` does (0059:211-222). Any text the engine accepts carries its zone, so the session's zone does not matter.
- Text PostgreSQL cannot read (SQLSTATE class 22), a number or a boolean takes the plain booking path. The engine refuses it there, and `booking_stock_paired` stands behind that.
- `now`, `epoch` and `infinity` do parse, so they reach the stock path (infinity as null, meaning no stated time). The booking text is unchanged and `booking_apply` refuses it by pattern. That call runs at `inventory-posting-service.ts:1732`, before any receipt, movement or cost row, and the transaction rolls back. An attested grant stays unconsumed; the unique index counts consumed grants only (0219:29-31), so it blocks no later try.

## 2. N1 (lock order): closed

- `lockLineStockHost` (`line-stock-hold.ts:1367`) runs before `assertPostingMasters` (`inventory-posting-service.ts:1994-2004`), so a slip or put-back now goes record, then item, like a hand-over.
- For a put-back it is given `image.original.record`, the slip, as the later `planLineStockPutBackHold` is.
- Other paths compared:
  - Hold, release and approved moves: stock identity locks, then record. Same order.
  - Line create, edit and archive: the record is locked first (`requireNothingWaiting`, `applyLineStockHold`), then the item. Same order.
  - Draft step: record, then slip, while a posting goes slip, then record. This opposition is older; the later relief lock already had it. The new lock only takes the record sooner.
  - Bill and Collect: source lines and header FOR SHARE; I found no item row lock before them.
  - Shipments, receipts and counts do not reach the new call (`isDocumentPosting` only).
- Disclosure: the query runs under the module role, in the slip's own company, after the read and grant checks. It returns nothing and ignores its row count. The record was already locked by the later plan, so nobody can lock a record they could not lock before.
- The race test is genuine. It holds the item row, waits until each side is queued in a set order, then requires both to finish, PostgreSQL's deadlock counter to be unchanged, and the right stock on both sides. With the lock removed, slip-first must deadlock.

## 3. Snapshot: closed

Compared entry by entry with BATCH-250 and main: every shared entry keeps its order, including the two `platform.attest_booking_approval` overloads (`human`, then `human_id`, as main). Against BATCH-250 only this packet's objects differ.

## 4. Controls and tests

- 15 controls; each `original` text occurs exactly once in its file. `unit-stock-stated-time` puts `new Date()` back, and `unit-stock-slip-lock-order` skips the new lock. Both target the defect they name.
- The record now lists 15/15 red and `document-post-posted-unreachable` red (N5).
- No test was weakened. `post` was split and still asserts `succeeded`. The stated-time test went from two forms to five. The fixture's item role became tracked so it can be compared with the linked role; the Hold race still locks the same item. The visit's new lines and lifecycle only add.

## Non-blocking notes

- R1. The record says "no other path was found that locks an item and then such a record". There is one: creating any record with two links locks the linked rows FOR SHARE in relation-id order (`module-runtime-interpreter.ts:9313-9331`), so a type linking to both an item and a holding record can lock the item first. The opposite naming clashed with the old slip order, so this round trades one rare case for another rather than adding a class. A deadlock rolls one side back whole: no wrong stock. `request-context.ts:72` describes this known case and retries it once for writes that use it. Correct the sentence in the record; the guarantees page already says "no wider claim".
- R2. The bad-time test does not include `infinity` or `epoch`. By reading both are refused; one more line in the list would prove it.
- R3. The 20 neighbour files and 16 older controls ran in fix round 1 and were not all rerun; the record says so. The slip suites were rerun. Full CI covers the rest.
- N2, N3 and N4 are now stated in the guarantees page as asked.

## Join notes

- Snapshot: this packet's order is now right. BATCH-250C (now 82566b3d5) still lists the two overloads swapped. The file auto-merges, so regenerate it on a C.UTF-8 cluster after the join.
- Migration number 0219 is still taken by both this packet and BATCH-250C. Renumber one and re-point its controls, code comments, guarantees page and snapshot.
- Shards 180 and 181 are still taken by both, with no merge conflict to warn of it. Move this packet's two files to 182 and 183.
- `CLASSIFIED` is still the only textual conflict: 1502 base, 1509 here, 1512 in 250C. The two new controls change TypeScript, not SQL, and did not move it, so expect 1519. Recount with `regen-shared`.
- Reader rung 142 is still free in main and in BATCH-250C at 82566b3d5 (by search).

## Not verified

- Nothing was run. Every count and red result is the writer's.
- Deadlock freedom is from reading lock order on the paths listed, not a proof over every path.
- Full CI had not run on this commit.


