# AGENTS.md — greenfield ERP operating doctrine

Single operating doctrine for every agent in this repository. CLAUDE.md points
here. Earlier doctrine: `.agents/skills/*/ARCHIVE.md`. If anything here conflicts
with the plan or an accepted ADR, say so and stop — do not improvise.

## RULE ZERO: GENERAL BLOCKS ONLY. IT COMES BEFORE EVERY OTHER RULE.

Owner, 27 December 2026: "never anything is created that cant be done using
general blocks"; "the engine, the screen, everything must be general, including
communicating between engines and blocks"; "engines and blocks ... or free code,
nothing can be hard coded". Pre-made pages are fine, made from blocks.

1. **Never build what a company could not put together itself in Customize.** No
   hand-made page, list, report, form, worklist, button or record type. NEVER.
2. **A block is missing? Stop the feature. Build the general block first.** Widen
   one that exists; a new one is the last way out, and the record says why. A missing
   block is never a reason to write the page by hand.
3. **A ready-made page is saved design made of blocks**, which Customize can open,
   change, copy and take off.
4. **Engines are general.** Money, stock, tax, bookings and checks stay code. An
   engine names no page, block, trade or other engine, and brings no page.
5. **Screens are general**: drawn from design, by the kind of part.
6. **The talk between them is general.** They meet only in the shared catalogues:
   what is known (`record-fact.ts`), can be done (`step-catalog.ts`), happened
   (`engine-facts.ts`) and can be listed (`engine-sources.ts`, SMART-LIST-1). An
   entry serves every block. No private wire. It does not fit? Widen the catalogue.
7. **No excuse counts**: "a company chooses to add it", "it is small", "only for
   now", "the smallest version", "the brief asks for it", "others do it so".
8. **The owner's example is never the scope.** A block works the same on every form,
   list and record, on those a company makes itself too, and can be used on all of
   them from the start; a company's screens change only when it adds it. Slice by
   capability (lines, linked records, files), never by document type: no "supplier
   bills first".
9. **Every record answers first**: which blocks make this, and can a company build
   the same without us? If not, it is not built. The proof is a test on a made-up
   record type that the code never names.
10. **A reviewer answers a breach with REVISE**, however right the figures are.
    This is checked before the join. `test/architecture/general-blocks.test.ts` sees
    page headings, addresses and change kinds, and its list of old ones only shrinks.
    A panel, a list, a button or a branch in an old page is yours to find.
11. **Only the owner allows an exception**, in their own words, with the date.

**Code in the sandbox is always allowed where it is needed.** Owner: AI may write
code for a customer, "for certain special queries or workflows"; "everything else is
blocks and engines". It is kept with that company, seen by it alone, changed and taken
off by it, runs in the sandbox and reads only what the person may read. It
proposes, through the shared safe actions, and has no network access. Owner,
30 December 2026: "Free, with limits. Companies tick what code does alone, money
included, with amount limits." So an act that the company's owner signed for
beforehand, up to a limit, is done at once (ADR-0073, "A standing yes"); everything
else waits for a person. Built for changing and making records, for goods that move,
slips and drafts of bills, and closed in the real sign-in; it issues, pays or sends
nothing by itself, and never signs or approves. The limits of plan 10.4 stand.
Owner, 27 December: it may look up data, run special workflows, and draw a company's
own screen with "what ever visual" and links to records, but "not actually able to
change anything". Such a screen shows only what the person looking may read.

**We build with the same things.** Owner: pre-made screens, features and modules are
fine, "but we too will use those same blocks, engines and AI code within sandbox". No
private door for us: what our modules use, every company can use, and a company can
open, change, copy and take off what we made. OUR code outside the sandbox for one
company, page, feature or module is a breach. What we ship uses sandbox code to find,
calculate or propose, never to draw a page, list, form or button.

**Not meant**: signing in, Customize itself, the general "read it and say yes" step,
refusals and error messages. They are the platform the blocks run on. Batches 277 to
281 were accepted before the rule: their hand-made pages are debt, on the list.

RULE ZERO decides what a thing is made of, never who may do what: every rule on
security, access, money, approval and company separation in the plan and the ADRs
stands above it.

## 1. What this repository is

- The greenfield north-star ERP. Program authority:
  `docs/greenfield-north-star-erp-platform-plan.md`. Authority order:
  RULE ZERO > plan > accepted ADRs (`docs/decisions/`) > skills (`.agents/skills/`) > this file.
- Execution state: `docs/execution/ledger.md` (what landed),
  `docs/execution/current-plan.md` (what is next; read its top section first).
- The prior repository `/home/rvham/2rain_erp` is a read-only quarry
  (`salvage-admission` skill).

## 2. The rule that governs the rest — proportion

Spend effort where a mistake would be silent.

**Do nothing that is not expected to find something** (owner, 28 December 2026).
Before an optional run, read or round, name what it could still catch. Nothing to
name: leave it out. What passed is not run again on the same files. A small fix gets its
own tests, plus a few important ones where it matters; a change of words or documents
gets no full run. Money, stock, permissions, company separation and migrations keep
one full run and one read. A required check is never skipped or bypassed: one that
asks for more than it finds is reported and changed.

**Pre-tenant development mode is in force** ([ADR-0066](docs/decisions/ADR-0066-pre-tenant-development-re-baselines-the-release-lineage.md)).
There is no production tenant. Until the first one, a storage change the planner
refuses is resolved by re-baselining the release lineage, not by building a
transition. The kernel's immutability mechanics stay in code and in tests.

## 3. Unit, partition, topology — corrected 2026-09-05

**The unit is a vertical**: everything an office worker needs for one
user-visible capability (the goods receipt end to end, then the sale). It is
chartered once, worked continuously and merged on CI green. **A vertical is never split by review size or lease convenience.** It
splits only at a user-observable boundary, and only by the orchestrator.

**Partition by dependency, not by file.** The serialization in this codebase is
the mount chain — `builder.ts`, the release lineage, the migration number
(renumbered at merge in build mode, §5; strict mode: still serializes) — plus
the posting kernel and the three record files. Two verticals that both mount a
module or both enter the posting kernel run **one after the other**; leases
between them are pointless; two that share none of that run in parallel with no
lease. **One trunk:** a branch is cut from `main`, never stacked on another, and
merges within two days or is dropped.

**Topology — the human is not the message bus.**

- **The BUILD agent owns the vertical end to end**: reads the charter, builds
  every slice, pushes, and **integrates its own vertical on CI green**
  (`git-workflow`, Integration). It writes the record and its two rows itself.
- **The orchestrator drives the program** (owner, 2026-11-17): it charters the
  next vertical (≤ 60 lines), launches BUILD lanes itself as Claude subagents
  (Opus for Critical or design-heavy work, Sonnet for mechanical work), launches
  and adjudicates the read of the trunk itself (§4), and keeps the plan honest.
  It does not stand between a writer and `main`.
- **The user tests when they choose** at a slice's "Test it yourself" and owns
  one-way doors and the week-6 decision. No review passes through the user.
- **Reviewers and writers read the kernel note, not the records.**
  `docs/architecture/posting-kernel-guarantees.md` states what the posting
  kernel guarantees, at which symbol, and why, in under sixty lines. The
  records and archives exist for the day something breaks.

**Checkpoints, not stops.** Every slice ends with a "Test it yourself" block
runnable in under ten minutes. **Stop only on the STOP list:** (a) a one-way
door — a canonical language version, a ruling on money, time or identity,
anything that survives a lineage reset; (b) a real dependency collision with a
parallel vertical; (c) a CI red the writer cannot make green honestly inside
the slice; (d) a design fork with product-visible consequences the plan does
not settle. Everything else the writer decides, notes in one line, and
continues. Mechanics: `mission-cadence`.

## 4. Review — one read of the trunk, after the merge

- **Nothing waits for a review.** While pre-tenant (no `rulings/first-tenant.md`,
  ADR-0066's switch) a vertical merges on CI green; review reads `main` afterwards.
- **Critical set.** Git pathspecs below include the posting-trigger/rebuild container. RLS/grant SQL is also Critical, including SQL embedded in executable files.

<!-- critical-pathspecs -->
`packages/postgres-provider/src/inventory-posting-service.ts`
`packages/postgres-provider/src/stock-serializer.ts`
`packages/postgres-provider/src/module-storage-materializer.ts`
`packages/platform-runtime/src/release-activation.ts`
`packages/postgres-provider/src/release-verification-service.ts`
`packages/platform-runtime/src/trust/**`
`db/migrations/**`
`test/architecture/first-party-names.baseline.json`
`test/architecture/first-party-names.policy.json`
`test/architecture/engines.manifest.json`
`test/architecture/general-blocks.baseline.json`
<!-- end-critical-pathspecs -->

- **A read is owed** — one fresh-naive Codex arm the orchestrator launches over
  the Critical diff on `main` since the last read — when that diff passes 400
  changed lines, and before a stage gate, the week-6 decision or the first tenant.
- **It asks whether the diff can do silent harm**: a wrong quantity or amount, a
  lost or repeated posting, a crossed tenant or company boundary, a wider grant,
  a missing audit row, a release passed that should be refused. Silent defects
  are fixed with a test. A failure that announces itself is filed as one line.
- **No confirm arms.** A fix merges on CI green and is in the next read's range.
  Mechanics: `review-tiers`.

## 5. Gates

- For the [merge queue](docs/execution/evidence-on-demand.md#packet-and-main-ci), lanes may open PRs from `packet/<ID>`. Include `docs/execution/packets/<ID>.md` with the line `CI tier: pull request`, finished before the full run; never push a commit only to cite a run. After a red full run let it finish, cure every red, push once: a [cure in tests or documents only](docs/execution/evidence-on-demand.md#a-small-change-after-a-full-run-ci-small-changes-1) does not run full again. Work in progress is a draft, and a full run starts only when the record says `Status: BUILT` or `CODE FINAL` (CI-ONCE-2). A red that looks like chance is repeated once; the same test red by chance a second time is a defect to cure. The orchestrator queues PRs, with a Critical read first for changes to `.github/` or §4 Critical paths.
- The queue runs full only when main moved, or when these files have no green run of their own on this main (CI-ONCE-1). After a landing main runs the security scans only; one full run each night is the net. Migration and rung PRs use the train until MERGE-QUEUE-1 control 4 is green and HOT-FILES-1 is on main. The orchestrator batches ledger and review-log rows on the fallback train.
- Lanes never push main, use `--admin` or bypass a ruleset. Before every direct main push the orchestrator runs `node scripts/check-merge-window.mjs <owner> <tip>`. Executable or Critical ranges and red main require exact full green. Live main queue commits are ineligible for trains.
- Lanes get migration and release schema snapshots [from CI](docs/execution/evidence-on-demand.md#regenerating-the-schema-snapshots-without-postgresql-ci-9). The evidence workflow runs up to 20 named tests in files mode. Preflight checks the [PostgreSQL shard budget](docs/execution/evidence-on-demand.md#postgresql-shard-time-budget-ci-9).
- **Evidence depth is proportionate.** One discriminating red per claim that a
  silent harm cannot happen. Elsewhere: tests. Nothing else is owed.
- **Resolving shared-file conflicts.** After `git merge origin/main`, take main's
  side of each conflicted derived file (`package.json` test lists, hygiene
  inventory, `reachability-producers.ts`, `CLASSIFIED`, `expectedTableCount`;
  keep both sides of the manifest's `tables`), run
  `node scripts/regen-shared.mjs --after-merge origin/main` (it runs
  `scripts/renumber-migrations.mjs` and `scripts/renumber-rungs.mjs`, then
  regenerates), commit. It names and refuses a dropped path or lowered count
  unless `--accept-removals`. CI runs `--check`.
- Docs-only commits re-run `scripts/check-records.sh` only; CI covers the rest
  on push.
- Standing rules that do not relax: no hard-delete paths for business data;
  elapsed-time logic uses a monotonic source and timing tests inject a clock;
  a gate observes the fact it asserts, never a proxy.

## 6. Records — one page, and the doctrine is frozen

- **A packet record is at most 80 lines**, in the template in
  `mission-cadence`: claims, gates, controls (silent-harm claims only),
  test-it-yourself, the `record-claim` block, decisions in one line each.
- A ledger row and a review-log row are **one line each**. `lanes.md` is retired:
  with one trunk, `gh pr list` shows what is open.
- **No new queue row without the step it blocks.** Non-blocking findings are one
  line in `current-plan-archive.md`, table *Filed during the freeze*.
- **Doctrine is delete-to-add.** A rule is added to this file or a skill only by
  deleting one of equal or greater length.
  Skill sizes are capped: `mission-cadence` 120, `review-tiers` 100,
  `git-workflow` 150 lines; `program-review`, `ux-grammar`, `salvage-admission`
  and `capture-learnings` unchanged.

## 7. Who edits what

The BUILD agent edits everything inside its vertical, including pins, manifests,
records and rows, and small bridges into accepted artifacts that its gates
demand — disclosed in one line, never stopped for. The orchestrator, when open,
makes the same mechanical edits on `main` directly. Nobody stops a lane for an
edit of a few lines.

## 8. Conduct and environment

- No secrets in source, fixtures, package revisions or prompts.
- WSL2 steps its wall clock backward ~2s under load (§5): tests inject a clock.
- A lane works in its own `git worktree`; never `git add -A`; never bare
  `git stash`/`pop` (`git-workflow`).
- Adjudicated lessons go to `learnings.md` via `capture-learnings`.

## 9. Skills

`mission-cadence` (the vertical and its checkpoints) · `review-tiers` (the read
of the trunk) · `git-workflow` (branches, freeze, merge, push, worktrees) ·
`program-review` (stage-boundary whole-app review, unchanged) ·
`salvage-admission` · `ux-grammar` · `capture-learnings`.
