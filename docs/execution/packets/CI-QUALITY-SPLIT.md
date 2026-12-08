# CI-QUALITY-SPLIT

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47989485248

CI only, no product change. The job `Clean install, quality, and build` carried
format, lint, typecheck, build, the unit, compiler, integration and agent suites
and the freshness checks in one 25-minute cap, and was cancelled on slower
runners (PR #215 timed out on 4 of 5 runs). No timeout was raised and no test
was skipped.

## What changed

- `quality` keeps the static checks, build, expected-red proof, release
  freshness and the cleanliness gate. It no longer produces executed-file evidence.
- New `unit` job (`Unit tests`): own clean install and build, `test:unit`,
  evidence `reachability-unit-<sha>`.
- New `node-suites` job (`Compiler, integration, agent and selected tests`): own
  clean install and build, `test:compiler`, `test:integration` and `test:agent`
  (full), `test:contracts`, the quick selected node tests and quick browser specs,
  evidence `reachability-node-suites-<sha>`.
- New `language-coverage` job (full only): `check:language-coverage` reads the
  evidence of unit, compiler, integration and agent, which now live in two jobs,
  so it runs after both on the downloaded artifacts and receipts.
- `reachability-producers.ts` / `quick-ci.ts`: producer `ciJob` ids moved to
  `unit` and `node-suites`. `check-ci-results.mjs` requires `unit` and
  `node-suites` on both tiers and `language-coverage` on full. The roll-up
  `needs` and `fail-fast` list the three new jobs. The hygiene and reachability
  architecture tests were updated for the new job ids.

## Measured (full run 47989485248, all green)

| Job | Before | After |
| --- | --- | --- |
| quality (one job, all node suites) | over 25 min on slow runners, cancelled | 3.0 min (04:50:06 to 04:53:07) |
| Unit tests | inside quality | 14.0 min |
| Compiler, integration, agent | inside quality | 4.9 min |
| Language coverage | inside quality | 0.6 min |

Longest job in the run: PostgreSQL composed application, 23 min against its
30-minute cap. Longest of the split jobs: Unit tests, 14 min against 25.

## Gates

Local: typecheck, eslint and prettier clean. `test:unit`: 15 failures that also
fail on `origin/main` here (`git show <sha>:apps/web/release/app.authored.json`
needs history this clone lacks); none touch CI files. Architecture and
PostgreSQL suites were not run locally. A dispatched quick run promotes to full
on a `ci.yml` change, so the quick-tier branch of the new jobs was not
exercised on its own; its `if` conditions and evidence paths were moved
unchanged from `quality`.
