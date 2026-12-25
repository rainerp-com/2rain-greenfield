# CI-TIMES-1 — the real times of the database tests

Status: BUILDING
CI tier: pending full

- Today: each PostgreSQL test file carries its estimate and shard on line 1
  (`scripts/pack-postgres-shards.mjs`); ci.yml starts the longest estimate first.
- Missing: many estimates are far under the measured time, so a long shard starts late.
- Slice: feed the brief's measured seconds (two green full runs of 25 December) to
  the packer and regenerate. No test, limit, timeout or hand-written workflow line changes.
