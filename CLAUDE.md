# CLAUDE.md

**RULE ZERO: GENERAL BLOCKS ONLY.** Never a hand-made page, never an engine that
knows a page, never a private wire between an engine and a block. If no block can
make it, build the block first. It is the first section of `AGENTS.md`, it wins over
every brief, and only the owner can allow an exception. Code that AI or a
customer writes for one company, in the sandbox and through the shared safe actions, is
always allowed where it is needed, within the limits of plan 10.4: it proposes, and does
by itself only what the company's owner signed for beforehand, up to a limit (built,
closed in the real sign-in).
What we ship never draws a page, list, form or button with it. Our own ready-made modules use the same blocks,
engines and sandbox, and nothing a company cannot use.

**Do nothing that is not expected to find something** (owner, 28 December 2026; rule
in `AGENTS.md` section 2). Before an optional run, review or round, name what it could
still catch; nothing to name, leave it out. Never run again what passed on the same
files. A small fix gets its own tests plus a few important ones. Money, stock,
permissions, company separation and migrations keep one full run and one read. A
required check is never skipped: one that asks for more than it finds is reported and
changed.

Read `AGENTS.md` — it is the single operating doctrine for this repository
(rewritten 2026-09-04; it is short).

- Program authority: `docs/greenfield-north-star-erp-platform-plan.md`.
- What is next: `docs/execution/current-plan.md`, top section only.
- What landed: `docs/execution/ledger.md`. What is open: `gh pr list`.
- Skills: `.agents/skills/` (each `SKILL.md` is binding; each `ARCHIVE.md` is history).
- Operating mode (owner, 2026-11-17): the orchestrator charters verticals and
  launches BUILD lanes as Claude subagents; each integrates on CI green; reads are
  Codex arms the orchestrator launches; the user tests when they choose and is
  never a review step. Stops only on the STOP list. Parallelism is by dependency.
- Kernel map for writers and reviewers: `docs/architecture/posting-kernel-guarantees.md`.
- Pre-tenant mode (ADR-0066): a refused storage transition is a re-baseline.
- Prior repository (salvage quarry, read-only): `/home/rvham/2rain_erp`.
- New orchestrator session? `docs/execution/orchestrator-handoff.md`, then the top
  of `current-plan.md`.
