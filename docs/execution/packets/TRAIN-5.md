# TRAIN-5 - integration train: 5 AMENDED packets (no migration, no rung), cut from main (#274)

Status: BUILT at full CI green (run 48755472356)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48755472356

Branch `packet/TRAIN-5` cut from `origin/main` `c42d0f106` (includes TRAIN-3). Each packet a two-parent
`git merge --no-ff` at its branch tip; every member based on `origin/packet/TRAIN-3` `5ea65f0fd` (on main), each
record's line 3 reads AMENDED, each review and ruling file read on its branch. Shared files resolved mechanically
(AGENTS.md §5); no packet semantics changed. Nine chartered; four out (Dropped). PR #274 (draft, base main); no member has its own PR.

## Packets
| Order | Packet | Pinned SHA (tip) | Review / ruling read | Train merge |
|---|---|---|---|---|
| 1 | BOM-1 | `4f48d67b5` | BOM-1-review: FIX 1-7 (ruling 2026-12-11) | `3490d602a` |
| 4 | SCHED-SPREAD-1 | `8d851733a` | SCHED-SPREAD-1-review: FIX all | `324f06fc8` |
| 5 | CCA-1 | `0f8f9c577` | CCA-1-review: FIX all | `862d934ac` |
| 6 | RB-2a | `03f671493` | RB-2a-review: FIX 1-8 | `b482bd562` |
| 8 | AIM-0 | `1920f9020` | AIM-0-review: FIX all eleven | `b217f5245` |

## Dropped (one line each; branches stay for their lanes)
- AIM-1b (`f2225ba89`): merged, removed before the first push. Its `import-profile` "the AIM-0 corpus: the profiler never
  silently contradicts the gold answers" reds `rental-repair/customers: DL # not secret`: AIM-0's fix round (`0e8de0508`)
  marks `DL #` secret; AIM-1b merged only AIM-0's `b42918d4`. Owed: re-score on AIM-0's tip.
- RB-1 (`d6add7802`): merged `8d6465ab8`, reverted `a59ddb576`. Round 1: SURF001_RUNTIME_BYPASS on
  `apps/web/src/report-pivot-view.ts` (surface-grammar-conformance, surface-runtime-seam); 7 new language obligation kinds
  (`$.surfaces[].report.body.columns*`, `subtotals*`) without a coverage decision (preflight, Language coverage obligations).
- BOM-2 (`3d71b025b`): merged `3b7c580c9`, reverted `5d18efa1b`. Round 1: its `db/schema.snapshot.json` carries the local-collation
  order of the two `attest_booking_approval` overloads (SchemaDriftError, shards 1, 3, 40); 5 new `$.lineFills[]` obligation
  kinds without a coverage decision; X29's `x29-line-fill-duplicate` still mutates 0089, which its 0141 redefines (expected-red-live-target).
- BOM-6a (`35e78c378`): merged `45b0e148a`, reverted `09bb70414`. Round 2: composed-application-verification "the
  catalog-extras entity item contributes its measured verifier scenarios" 25 !== 23 (`composed-application-suite.ts`
  `assertCatalogExtrasVerificationCoverage`): its two item fields add two scenarios; the pin is the lane's re-record.

## Migrations and rungs
- None in the final train; stream 0001..0140 as main. BOM-2's `0141_line_fill_append_source.sql` (next free on main, no
  rename) and operation rung 109, and RB-1's surface rung 107 (followed main), left with their drops.
- TRAIN-4 (unmerged) collision recorded: BOM-2's 0141 collided with TRAIN-4's `0141_booking_state_limit.sql` (gone with the
  drop). No rung collision (TRAIN-4 110); no shard collision (TRAIN-4 adds 81, 83, 84).
- `db/schema.snapshot.json` and the fresh-tenant replay snapshot equal main's (both regenerated locally identical before the drops).

## Conflicts and resolution (mechanical only)
- `package.json` test lists: train side, then `node scripts/regen-shared.mjs`; reverts use `--accept-removals` for the dropped files only.
- `reachability-producers.ts`, `repository-hygiene.test.ts`: union, train side first, then regen-shared.
- Placement (in revert `5d18efa1b`): BOM-2's fix had moved BOM-1's `line-fill-member` postgres-64 -> 60; its revert put it back
  on 64 (then 500 s > 480 s with BOM-6a); header set to postgres-60 (460 s), BOM-2's placement. Limit unchanged.

## Gates (local)
- Final tree `09bb70414`: typecheck, eslint, prettier green; `regen-shared --check` green; test:unit 1627/1627;
  test-reachability 20/20; `check-expected-red` validate OK (1965 entries in 155 manifests).
- Before the drops: test:unit 1687/1688 (the red is AIM-1b's); renumber-migrations/-rungs `--check` green; schema snapshots
  regenerated identical; PostgreSQL (apt 16, fake-docker) line-fill-member, line-fill, line-fill-append, catalog-planning-fields,
  link-grouped-views, report-admission, report-pivot-provider, staff-signin green; after: line-fill-member 1/1.
- `test:architecture` at `5d18efa1b`: 364/370; the 6 reds are matrix lock/lease/container harness tests (sandbox, seen on base by BOM-6a).
- `expected-red --run`, all killed as declared: BOM-1 4/4 (again after the drops), SCHED-SPREAD-1 15/15, CCA-1 9/9, RB-2a 13/13,
  AIM-0 12/12; dropped members also red as declared before their drop (BOM-2 9/9, BOM-6a 5/5, RB-1 10/10).
- Full CI round 1: [48741091909](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48741091909) at `b217f5245`: red (causes under RB-1, BOM-2).
- Full CI round 2: [48746068551](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48746068551) at `5d18efa1b`: red only on
  PostgreSQL composed application (BOM-6a, above), with reachability and gate following; 104 jobs green.
- Full CI round 3: [48751631011](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48751631011) at `09bb70414`: success (107 jobs green, 2 skipped).
- PR-path fix `11571d793`: the promoted PR run (merge commit, `git diff --check main...HEAD`) reported AIM-0's CRLF corpus CSVs
  as trailing whitespace (the dispatched run checks only `git show --check HEAD`); `.gitattributes` adds `whitespace=cr-at-eol`
  to the `-text` corpus rule (bytes unchanged; other trailing whitespace still reported).
- Full CI round 4: [48755472356](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48755472356) at `11571d793`: success
  (107 green, 2 skipped); the PR merge-commit run [48755846883](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48755846883) also success. Later commits are records only.

## Decisions
- Drops after the first push: `revert -m 1` (no force push), tail first. AIM-1b dropped before any push (local reset of its merge).
- Never enqueued; main not pushed. On merge, the five member branches are on main.
