# BUILD-CHECK-1: do these finished commits build?

You are a small cloud lane: nothing is written in the product, nothing repaired. Agreement `desk-build-before-ready` (1 January): before a piece says it is ready, `pnpm build` and `pnpm typecheck` pass on exactly that commit.
Node 22.22.2 and the locked packages only. For each commit, in this order, from a clean checkout of it (`git clean -xfd` of build output between them, `corepack pnpm install --frozen-lockfile` again when the lock file differs):
1. `168ea66a84` (CHECK-JOIN-1, first part)
2. `8f7ef28ede` (WORDS-PLAIN)
3. `3562d9b8f2` (STOCK-REASON-1)
4. `154b806074` (CHECK-JOIN-1, tip)
Run `corepack pnpm build`, then `corepack pnpm typecheck`; where a built server exists, start it once without a database and see that it gets as far as asking for its settings (batch 305 built and did not start). Write down the exit code of each, and for a red the first error with its file and line. A red that also stands on the commit the branch was made from is named as that.
**After each commit push** `reviews/BUILD-CHECK-1.md` on the new branch `claude/build-check-1` (from `origin/claude/fit-brief`): a table of commit, build, typecheck, start, seconds. Last commit `DONE BUILD-CHECK-1: ALL GREEN` or `DONE BUILD-CHECK-1: RED <commits>`. Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
