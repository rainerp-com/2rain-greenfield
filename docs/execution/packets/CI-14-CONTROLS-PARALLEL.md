# CI-14-CONTROLS-PARALLEL

Status: BUILT. Tip: 905e97e17fe3a67b40adcdc4d47aecb28949aa4f (record commit follows it).
Change: expected-red control matrix `max-parallel` 4 -> 40 in `.github/workflows/evidence.yml` and `main-evidence.yml`. Nothing about what runs changed. The mode=files matrix and ci.yml have no cap, so they were left alone. No comment or git history gave a reason for 4, and no shared resource is named.
Test pin: `test/architecture/evidence-on-demand.test.ts` pinned `max-parallel: 4`; that one literal now reads 40 (it is the value this packet scopes, no other assertion touched).
Before: main controls run 46273421367 (20 controls, 4 at a time) took about 20m19s wall.
After: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46289803441, the same 20 controls, all started within seconds of each other, all success, about 16m18s wall (now bounded by the slowest control, ~15m, instead of queueing).
Files mode (repository-hygiene + evidence-on-demand tests): https://github.com/rainerp-com/2rain-greenfield/actions/runs/46289806274 success.
Full CI: first run 46289811779 failed (PostgreSQL commercial workflows job hit its time limit; the rerun-failed-jobs attempt then tripped reachability on stale `-1` evidence). A fresh dispatch is green.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46296334588
Local note: scripts/preflight.mjs failed in the shallow cloud clone (records, expected-red, lock-observability, surface). The lock-observability failure also occurs without my change.
checklist: pass (CI config only; no refusal codes, SQL objects or stored shapes touched).
Review focus: 40 concurrent runners per control run; confirm the repo's runner allowance covers a train plus other lanes.
