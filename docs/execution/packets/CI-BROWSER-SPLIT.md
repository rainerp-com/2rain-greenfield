# CI-BROWSER-SPLIT — split the default browser job under its 20-minute bound
Status: BUILT

Tier: CI (full)

Branch: `packet/CI-BROWSER-SPLIT`

Base: `00e3e241a` (origin/main at start)

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47595313495

## Claim

The full-tier "Browser runner" job ran 16.5-19.5 minutes and timed out once at 20
with all 94 tests passing (run 47578667832). The limit is not raised. A new suite,
`browser-surfaces`, takes four of the slowest specs; every spec still runs in
exactly one suite.

## Split

Durations from the green full run 47583638680 (job wall 15.9 min, 94 tests, 2
workers; per-spec figures are summed test time):

| Spec (whole, unmodified) | Summed min | Now in |
| --- | --- | --- |
| order-entry.spec.ts | 4.6 | browser-surfaces |
| planner-map.spec.ts | 4.2 | browser-surfaces |
| dispatch-day.spec.ts | 2.1 | browser-surfaces |
| order-pricing.spec.ts | 1.8 | browser-surfaces |
| customer-defaults, declared-list, meta-sales, staff-signin + 8 small specs | 13.9 | browser |

Measured (run 47595313495, job wall time): Browser runner 15.9 -> 10.2 min; Surfaces browser runner 8.4 min. Run green.

Registrations mirrored (as for `browser-operations`): `playwright.surfaces.config.ts`,
`surfacesBrowserSpecs` in `playwright.shared.ts` (default config ignores it),
`test:browser:surfaces` script and the aggregate `test` script, `run-matrix.sh`,
reachability producer `browser-surfaces`, ci.yml job + evidence artifact + ci-gate
`needs`, hygiene test (command and job), reachability test (explicit assertion that
the four specs run only in `browser-surfaces`, beside the existing every-spec-in-
exactly-one-job check). No ledger row (not required for a CI packet).

## Test it yourself

Open the full CI run below: "Browser runner" and "Surfaces browser runner" each
finish well under 20 minutes, and ci-gate is green.

## Decisions

- Four specs moved (12.7 of 26.6 summed minutes) to balance the two halves.
