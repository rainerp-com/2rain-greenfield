# CI-SMALL-CHANGES-1 — a small change no longer costs a full run

Status: CODE FINAL (review ACCEPT)
CI tier: pull request
Branch `packet/CI-SMALL-CHANGES-1` from main `9eba30306`. No product code, no migration, no grant. Owner, 26 December 2026: "to many times a small change creates a full test run or even a small one it shouldnt please help me fix this".

## What was measured (25 December 10:05Z to 27 December 03:30Z)
- 33 full runs were started on pull requests; 6 were green, 24 were cancelled. Five pull requests merged.
- Of 16 pushes that followed a full run on the same pull request, 9 changed only tests, test helpers and records, or nothing at all.
- Each batch then pushed a commit that only pasted the run's URL into its records: 23 to 31 minutes of quick jobs, six times.
- PR 266, an old session's branch, started 8 of the 33 and none finished.

## What changes
1. **A cure in tests repeats what it can change.** `.github/scripts/pr-narrow-reuse.mjs`: when only tests, test helpers, controls and records changed since a full run on the same base, the push runs the quick jobs, the changed tests, the tests that reach a changed helper, and every file of each database shard that was red or unfinished. Anything else, anything unclear and more than 25 minutes of files runs full.
2. **No commit to cite a run.** `CI tier: pull request` is a final tier line. main takes a pull request only through the queue, and the queue only with a green `CI gate` (read from the ruleset of main). The train (`candidate/*`) still names its run.
3. **A draft starts no full run.** It gets the quick jobs, and its `CI gate` stays red when it needs full; ready for review starts it.

Unchanged: the merge queue runs everything on the exact commit. A pull request from another repository, main and an explicit full request run full as before.

## Replayed on real runs, as they stood at each push
| Push | Decision |
|---|---|
| 275, second (`307a7a577`) | small: 11 files, about 22 minutes, 3 shards not green |
| 275, third (`907cee3cb`) | small: 6 files, about 16 minutes, 2 shards not green |
| 276, third (`8f2afafe9`) | full: the run before was stopped with 42,562 s of files open |
| 272 (`baa638c00`), 274 (`2b9e9fda4`), 278 (`0802053dc`), CI-CHECKOUT-1 (`4ca7829e6`, `ea650ec22`) | full: the run before was stopped before its composed, sales or browser jobs ended |
| 273 (`9751c211b`, an empty commit) | full: the run before was stopped before language coverage |

The rule needs answers to reuse: a run stopped early gives none. Hence the new line in `AGENTS.md`: let a red run finish, cure every red, push once.

## Review
Independent read, REVISE at `794217d0f`: main and the queue are never less than full; six points, all cured, each with a test, ACCEPT at `54b14ca2e` (its one leftover, a skipped roll-up, is cured after it): a draft's gate stays red while full is withheld; a full run of the head itself counts; a roll-up that is red alone runs full; a stopped job is not outvoted by a green one; the re-merge tool knows the new line; the train checks only the records it brings. Filed by the reader: language coverage is not repeated when a changed test stops writing its receipts, and the older records reuse (CI-SPEED-3) does not look at the head's own full run. The queue catches both.

## Gates
- `pr-narrow-reuse` 15 of 15, `ci-tiers` 16 of 16, `pr-records-reuse` 18 of 18; `ci-checkout`, `main-push`, `broken-build-stop`, `ci-main-push`, `merge-queue`, `remerge-packet` green.
- ESLint and Prettier on the changed files, `regen-shared --check` and `check:expected-red` green.

## Not verified
- The rule has not yet decided on a live pull request; that needs it on main, or a second push of this one.
- The whole typecheck and architecture suite did not run on the laptop (memory); this pull request's own run does both.

## Decisions
- No expected-red control: outside the five areas. Normal tests only.
- `runReader` in `pr-records-reuse.mjs` is the old lookup code moved into a function, its text unchanged, so its controls still apply.
- A red shard repeats all its files, because a red shard leaves no list of which file failed.

## Filed
- The queue repeats the full run on the tree the pull request already tested (all five merges since 25 December differed in packet records only; two of seven queue runs failed on a GitHub download or a container start). Reusing it there is the owner's decision.
