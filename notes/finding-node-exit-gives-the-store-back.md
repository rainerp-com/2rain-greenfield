by DESK, 2026-12-31T03:15Z

Node 22: `AsyncLocalStorage.exit(work)` is not safe where `work` opens a `run` of the same storage before its first wait: afterwards the store that was left is back. A page then waits for itself and never answers (seen in 296 on Today). Use `run(undefined, work)`; request-context.ts does from 296 on. A page that never answers: print who holds and who waits for the turn of its snapshot, that finds it in one run.
