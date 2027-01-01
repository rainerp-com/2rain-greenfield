Verdict: ACCEPT
9ad82cbef9ae64828781998b644a3e9feced23e7

Read by READ-EARLY-CHECK-BUILDS-1 against b8caa12979, by git only; no suite was run. The tip d5619321b523e1cb14e1e6703ab8a8547e25c78a was read too: it changes one line of the record and nothing else, so this verdict holds for it.

## Musts
None.

## What was looked at
- **RULE ZERO.** No product code. The one test file known by name is in the workflow that tests, not in an engine.
- **A check that stops nothing any more: no.** In ci.yml only the limit of memory and its comment change; the same two commands run and their result still decides `broken`. In evidence.yml nothing is taken away and no step has `continue-on-error`. In the new job a red build makes the job red, and the type check after it cannot make it green again.
- **Where the new job runs.** It needs `select-files`, which runs only for a dispatch with mode=files. In every other mode, and on a pull request, that job is skipped and so is this one, although `program` is true by default.
- **A wider right or a secret: no.** The token stays `contents: read` for the whole file, no job has rights of its own, no secret is named, the checkout keeps no credentials, and the two actions are at the commits their neighbours use. The job runs the code of the commit under test, as the files jobs already do.
- **An input that reaches a shell: no.** `program` is a yes/no and stands in one `if:` only. `matrix.file` is compared in an `if:`, not written into a command. The checkout takes the full commit that `select-files` resolved.
- **The build script.** The same compiler (TypeScript is a direct dependency, so the path is there), the same project file, now with a named limit. The limit on the command line wins over NODE_OPTIONS. Nothing in .github, scripts or the architecture tests pins the old text.
- **Memory.** The two parts of the type check run one after the other, so 8192 is the most at one time, on a machine of 16 GB.
- **document-templates.** Its test is red under CI when dist/ is missing, so a path written in an odd way that misses the new build step is red, never falsely green.

## Shoulds
1. `test/architecture/evidence-on-demand.test.ts` pins the name of the new job, its checkout and that an `if` uses an input, but not what the job does. Taking out `pnpm build` or `pnpm typecheck`, or adding `continue-on-error`, would leave the test green. Pin both commands, `if: inputs.program` and `needs: select-files`.
2. `scripts/preflight.mjs`, step `declarations`, calls `tsc --project tsconfig.build.json` by itself and so does not get the new limit. It is the same program that took 3.93 GB with CHECK-JOIN-1, near Node's own limit of about 4.1 GB. Give it the limit too, with its pin in `preflight.test.ts`.
3. GitHub takes the workflow from the branch in `--ref`, not from the commit in `ref`. An early check started from a branch without this piece has no `build and typecheck` job and says nothing about it. Once this is on main, start early checks with `--ref main`, and look that the job is in the list.

## Not shown yet
That GitHub turns red for 67912e75b1 and green for a commit that builds. Runs 53063549505 and 53063545510 were still queued when this was written. This verdict is on the code and does not depend on them; the piece's own "done when" does, so look at them before the piece is called done.

## For the owner
Nothing to decide.
