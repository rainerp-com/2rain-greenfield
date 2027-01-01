# BUILD-CHECK-2: does this finished commit build?

As `BUILD-CHECK-1.md` beside this file says (read it whole, with its machine and its words), for one commit: `10fd4f726e` (`packet/PARTS-1-AWAY`, "CURED PARTS-1 SLICE 1"). `corepack pnpm build`, `corepack pnpm typecheck`, one start of the built server.
Then the same once more for it merged with `packet/BATCH-307` at its tip in a throw-away tree (conflicts only in `ci.yml`, `package.json` and the list of tests: take 307's and run `node scripts/regen-shared.mjs`), and there `node --import tsx --test test/unit/parts-away*.test.ts`. Nothing of that merge is pushed.
Table in `reviews/BUILD-CHECK-2.md` on the new branch `claude/build-check-2` (from `origin/claude/fit-brief`). Last commit `DONE BUILD-CHECK-2: ALL GREEN` or `DONE BUILD-CHECK-2: RED <what>`.
