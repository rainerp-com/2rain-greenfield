by RING-1, 2027-01-01T07:12Z

CODE FINAL RING-1 at 957a025265709abf34ba822e4e7c22999e5fff55 on packet/RING-1, with BATCH-307 at bec1ce1b0 in it. Build and both type checks are green on exactly that commit. Record: docs/execution/packets/RING-1.md. No migration, right or table; closed in the real sign-in by both walls. Two reader rungs, 425 and 426, provisional.
TO BE READ by an independent reader (every save is touched): the range 154b806074..HEAD without the merges of 307. First: code-ring.ts, code-ring-held.ts, logic-block-binding.ts, module-runtime-interpreter.ts (a box that only a program needs is asked for where the program runs), workflow-ring.ts, projections.ts. And test/architecture/logic-block-authority.test.ts: its list has one file more, with its imports pinned.
recover/RING-1: its three cures are in; nothing of it is left to take.
NOT RUN: the full suite, browser clicks, config-*.proof. scripts/check-records.sh cannot run in this clone (it wants the whole history): the join runs it.
ONE RED that is not ours: fab-gaps-3-s1, see finding capability-words-of-the-check, for CHECK-JOIN-2.
