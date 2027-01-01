# BUILD-CHECK-1: do these finished commits build?

Node 22.22.2, pnpm 11.9.0, `pnpm install --frozen-lockfile`; the lock file is the same in all four.
Each commit has its own fresh checkout, instead of one that is cleaned between them. Two commits run
at the same time, so the seconds are longer than for one alone.
Start: `pnpm start` once after the typecheck, without `DATABASE_URL`. It is good when every module
loads and it stops at the missing database; its exit code is then 1, as expected.

| Commit | Piece | Build (exit) | Typecheck (exit) | Start (exit) | Seconds build / typecheck / start |
|---|---|---|---|---|---|
| `168ea66a84` | CHECK-JOIN-1, first part | green (0) | green (0) | reaches the database step (1) | 78 / 239 / 3 |
| `8f7ef28ede` | WORDS-PLAIN | green (0) | green (0) | reaches the database step (1) | 87 / 232 / 3 |
| `3562d9b8f2` | STOCK-REASON-1 | green (0) | green (0) | reaches the database step (1) | 83 / 235 / 3 |
| `154b806074` | CHECK-JOIN-1, tip | green (0) | green (0) | reaches the database step (1) | 85 / 221 / 3 |

Where the start stops: without `DATABASE_URL` the server tries to start its own PostgreSQL with
`docker run`, and this machine has no Docker running (`COMPOSED_APPLICATION_START_FAILED`).
Nothing after that step was tried.

Result: ALL GREEN. All four commits build, typecheck and load.
