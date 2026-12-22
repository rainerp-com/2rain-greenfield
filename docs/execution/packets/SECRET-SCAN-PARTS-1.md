# SECRET-SCAN-PARTS-1 — The growing half of the secret scan runs as four parts, each commit in one

Status: BUILT (lane gates below; full CI rides the orchestrator's batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50594610357
Branch `packet/SECRET-SCAN-PARTS-1` from `d772dd70d`. No §4 Critical path; `.github/` changed, so a read is owed before queueing. No migration, no stop taken.

## Claims

1. The ancestry range and remainder parts 1 to 4 together are `git rev-list --all`, each commit once. Every job checks this on the history it sees, prints the counts, and refuses otherwise.
2. A commit's part depends only on its own hash, so a branch pushed between two jobs' fetches moves no other commit.
3. A secret in any batch fails the part that holds its commit, and only that part.
4. A scanner error fails the scan. Gitleaks v8.30.1 exits 0 when its own `git log` fails (it logs `ERR` and reports no leaks), so before this packet such a failure passed in every scope.
5. No time limit, scanner version, rule, ignore entry, diff filter, commit or ref was changed or left out.

## Decisions

- The part is the leading hex digit, four digits to a part (`034d`, `15be`, `267f`, `89ac`): even for new commits, and the grouping balances the bytes of today's history. Contiguous digits gave 335 to 508 MB.
- Explicit commits go through `--no-walk=unsorted` in batches of 1,000 (41,038 bytes; one argument may hold 131,072). v8.30.1 splits `--log-opts` on single spaces. Each batch writes `gitleaks-clean-<n>.json`.
- An empty part is skipped with a message, because git reads an empty list as `HEAD`.
- The error check applies to `all` and `ancestry` too. The six scan logs read from three green runs contain no `ERR` line.
- A clone that borrows objects from another repository gets those mounted: such a local scan read nothing and passed, and would now be refused.
- The dependency audit and the negative fixture still run in every job, now five instead of two.
- The scope `remainder` is gone and is refused as unknown. The required check is `CI gate`, which reads the `security` job as a whole, so no protection rule names the old job.

## Slices

One slice: the script, the job matrix and the contract test.

## Controls

`test/evidence/SECRET-SCAN-PARTS-1.expected-red.json`, killed by `test/integration/security-scan-contract.test.ts`, 3 of 3 reproduced and restored:
- `secret-scan-division-complete` -> claim 1
- `secret-scan-batch-failure` -> claim 3
- `secret-scan-silent-error` -> claim 4

## Gates

Laptop, one at a time, 2026-12-19/20. The history counts are the clone's refs at that moment.
- Contract test 9 of 9 at `e8ef5418f`. Architecture: test-lock-observability 20/20, ci-tiers 16/16, main-push 6/6, ci-main-push 21/21; unit merge-queue 6/6; repository-hygiene 12/13. The failure is "matrix lock and legacy-process waits": it refuses to start beside another lane's `north-star-hold-writers` container (preflight skips this test).
- Real history, script with a stand-in scanner: 5,469 ancestry + 7,919 remainder = 13,388 commits; the four parts' union equals `rev-list --all ^cutoff`, none twice.

| Part | Commits | Diff bytes |
| --- | --- | --- |
| 1 | 2,013 | 409.7 MB |
| 2 | 1,991 | 389.5 MB |
| 3 | 1,926 | 387.0 MB |
| 4 | 1,989 | 397.7 MB |

- Real scanner, temporary repository: the secret planted on a side branch failed remainder-4 (its commit starts with `a`); the ancestry and the other three parts passed.
- Real scanner, one real batch (second of part 2: 994 commits, 131 merges, 223.0 MB of diff): 857 commits scanned in 98 s. The same 857 commits have the same diff sizes in the old range walk, so merges are treated as before.
- Eslint and prettier clean; type check of the contract test clean. The whole-repository type check was stopped (about 2 GB of heap, not finishing) and is left to CI.

## Test it yourself

```
node --import tsx --test test/integration/security-scan-contract.test.ts
```

Nine tests pass. They run the real script in a temporary repository with side branches and merges; Docker is a stand-in that gives the options to the real `git log`.

## Filed

- A scanner whose `git log` is killed without writing to stderr still looks like a short, clean scan; this was so before the packet.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SECRET-SCAN-PARTS-1","base":"d772dd70d4c41137a443bef00c31c3a5a577a079","head":"e8ef5418f76a443baeabad9c7a74cb1451c7b6d2","changedPaths":[".github/scripts/run-security-scans.sh",".github/workflows/ci.yml","test/evidence/SECRET-SCAN-PARTS-1.expected-red.json","test/integration/security-scan-contract.test.ts"],"symbols":[]}
```
