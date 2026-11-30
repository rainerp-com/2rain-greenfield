# CLOCK-FIX-2 — dated test clocks derive from the current time
Status: BUILT (test-only; no production change). PR: #153 (https://github.com/rainerp-com/2rain-greenfield/pull/153)
Fixed: workflow-consumer.test.ts timer start/due and agent-tasks.test.ts agent clock now derive from Date.now(); assertions keep their intent.
Audit: other fixed clocks in test/ and apps/web/test are pure injected clocks (no DB now() comparison); customize-inspection spec already fixed on main (d8491489).
Evidence (files): https://github.com/rainerp-com/2rain-greenfield/actions/runs/46300504538 success
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46300508214
Final-head full: re-run after this record commit (docs-only delta over 01782967).
