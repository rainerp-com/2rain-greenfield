# CI-INSTALL-RETRY: retry dependency installs on transient network errors (GATE packet: .github/workflows is Critical)

- Status: DONE: full run green on the packet tip.
- Tip: fb50a019f72d6bad7c35e419ac372635c460efa6 (this record follows it).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47081177855
- Problem: "Install frozen dependencies" failed before any test on registry.npmjs.org flakes (runs 47023175795 BodyTimeoutError; 47027508461 and 47072304212/47077626075 ConnectTimeout on pnpm-11.9.0.tgz), each forcing a full rerun for the reachability gate.
- Done: scripts/ci-install.sh runs `corepack pnpm install --frozen-lockfile --reporter=append-only` up to 3 attempts (sleeps 10s, 30s; retry only on non-zero exit) with pnpm fetch retry env. Every install step in ci.yml, evidence.yml, main-evidence.yml and analysis-fixture.yml calls it. Two architecture pins now pin the script.
- No gate weakened: `--frozen-lockfile` kept (a real lockfile mismatch fails all attempts); no test, budget, reachability gate, job name or matrix change.
- Not verified: the retry path itself did not trigger in the green run (no flake occurred); the script was syntax-checked only.
