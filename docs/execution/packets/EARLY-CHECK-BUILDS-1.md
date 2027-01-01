# EARLY-CHECK-BUILDS-1 — the early check sees a commit that does not build, and the type check has room

Status: CODE FINAL
CI tier: pull request
Branch `packet/EARLY-CHECK-BUILDS-1`, from `packet/BATCH-307` b8caa12979. Critical: `.github/workflows` alone. Nothing of the product, no right, secret, action or package is new. **RULE ZERO. Which blocks make this?** None: it is how the team tests.

**For the owner.** Before a batch gets its whole run of 45 minutes, about 90 tests run early. They read the sources, so a program that does not build at all went through green, and the whole run was lost: batches 305 and 307. The early check builds the program now too, and says so within minutes.

## What changed
- **`evidence.yml`, mode=files:** one job `build and typecheck` beside the files. Red when the build or the types are red; each is run even when the other is red. With several dispatches for one commit, `-f program=false` on all but the first, so that it is built once.
- **`document-templates.test.ts`** gets the build before it runs in that mode. It starts the built server, and was red there for that alone.
- **Memory.** Measured with `--extendedDiagnostics`:

| | batch 307 | with CHECK-JOIN-1 (batch 308) | limit before | limit now |
|---|---|---|---|---|
| type check of the database tests | 6.07 GB | 6.18 GB | 6.29 GB (`ci.yml`) | 8.39 GB |
| `pnpm build` | 3.71 GB | 3.93 GB | none named, so Node's own: 4.1 GB on a machine of 16 GB | 6.29 GB, in the script itself, for every job that builds |

  Without this the next pieces make every job red for memory, and no fault is there. A second cut of that type check was tried and left: 5.1 GB for each half, and about a minute more in every run.

## Checked in the lane
On this machine, 0 failed unless said:
- `pnpm build` by the new script: green, and the built server is there. Eslint, prettier, `regen-shared --check`.
- The architecture tests that read the workflows or the scripts: `evidence-on-demand` 10 (its pins name the new job, its checkout and its input), `ci-tiers` 20, `ci-checkout` 12, `broken-build-stop` 3, `main-push` 8, `pr-narrow-reuse` 34, `pr-records-reuse` 19, `proven-reuse` 15, `type-check-parts` 1, `test-reachability` 27, `repository-hygiene` 13 of 14 (the one wants a real Docker, as in every record before).
- **Still running when this was written:** `preflight`.

## Not shown yet
That GitHub turns red for a commit that does not build: asked of the desk, with 67912e75b1, which did not build (a type that was not exported), and a commit that does.

## Test it yourself
`gh workflow run evidence.yml --ref packet/EARLY-CHECK-BUILDS-1 -f mode=files -f ref=67912e75b171decc4dbf44fee9c12b9c278ff781 -f files="test/unit/list-look.test.ts"`: the file is green, `build and typecheck` is red.
