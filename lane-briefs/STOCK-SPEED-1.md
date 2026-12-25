YOUR ID: STOCK-SPEED-1. Make every stock step fast: find out why, repair it at the cause
Read first, binding: `lane-briefs/OWNER-RULES-1225.md`, then AGENTS.md. Base commit: 2d55460efb8711cd79faec5167d9df578d25989a (batch 274, joined). Branch `packet/STOCK-SPEED-1`. No PR, never main, never force. Commit and push often. Before you change 0304-0318 read what `origin/packet/BATCH-272` changed since your base (`git diff 2d55460ef..origin/packet/BATCH-272 -- db packages`), and merge that branch first.

WHAT WAS MEASURED (GitHub runner, test/postgres/batch-272-direct.test.ts, a company with a handful of rows)
- The preview of "Receive" for a direct delivery (two halves, carried out and undone): 3.2 s and 6.8 s on two installs. The preview of taking it back: 4.8 s, and once over its limit of 15 s on a slow machine, which made a full run red.
- Single statements inside it, each about 250-300 ms on one install and about 600-700 ms on the other, several times per press:
  - the read of the stock book (`SELECT (book->>'stockJournal')::boolean AS "stockJournal", book->'facts' ...`),
  - `north_star_internal.stock_check_document($1,$2)`,
  - `platform.inventory_finish_document($1,$2,$3,$4::jsonb)`,
  - `north_star_internal.inventory_return_basis(...)`.
- The tax report had one known cause of this kind, repaired in 0318 on BATCH-272: the whole design (storage projection, query catalog) was handed to a helper and unpacked again for every row.

WHAT TO FIND OUT FIRST (push it as the first commit, 30 lines in the packet record)
Where the time goes in each of the four, with `EXPLAIN (ANALYZE, BUFFERS)` of the inner statements or `auto_explain` with nested statements: is it the unpacking of the design per call or per row, a missing index, a plan that is bad because a table is new, planning time, or a guard that runs for each row? Say it with numbers. Guess nothing. Compare a small and a large design (the proof company of `test/helpers/proof-*` against the smallest one), since what grows with the company's design hurts most.

WHAT TO BUILD
1. The repair at the cause, in one new forward migration (0327, provisional): the same answers, the same refusals in the same order, the same locks in the same order, the same rights. A slimmer JSON, the design read once per statement, an index, or one set-based read instead of one per row. No cached copy that can go stale, no longer time limit, no check removed.
2. The program's side where it asks the same thing twice within one press and nothing can have changed in between under the locks held. Leave it when you cannot prove that.
3. Aim: no single statement of an ordinary stock press over 100 ms on a runner; the paired preview under 2 s. Say honestly what you reach.

PROOF
- A test that the old and the new function answer the same over many made-up documents (receive, ship, take, put back, move, count, two units of measure, serial and lot, a company without stock books, partly unknown cost), refusals included. Keep the old text in the test only.
- Before and after, in ms, in the record: five presses each, small and large design.
- Every existing stock, booking and direct delivery test file you touch the path of.
- Controls: stock is one of the five areas; write them only for a new rule or a rewritten guard. None for speed.

This is stock and money: ONE design read, then ONE code review. Push the findings note and go on building; I start the read when I see it. Report "code final" in the last commit's subject. Packet record at most 80 lines, plain words.
