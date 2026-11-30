# REMERGE-BOT — Mechanical packet re-merges with fresh full CI

Branch `tooling/REMERGE-BOT` · [PR #165](https://github.com/rainerp-com/2rain-greenfield/pull/165).

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46393318119

## Claims

1. A detached worktree merges current main, renumbers migrations and reader rungs, and obtains any updated schema snapshots from the pushed SHA through evidence CI.
2. Renumbering preserves SQL bytes and re-points control targets while preserving their replacements and expected failures. The bot refuses missing, ambiguous and no-op mutations in the resulting tree before pushing.
3. The bot uses its installed tooling and disables Git hooks. It rejects invalid UTF-8 paths and pushes only fast-forward updates to the packet branch.
4. The bot runs full CI before citing the run, then runs full CI again on the record commit. It prints the open PR number when the final full passes.

## Decisions

- CI reuse and queue exemptions were removed. The CI workflow and tier checker match main.
- The bot converts a quick or pending declaration to a full citation as part of the record edit.

## Test it yourself

```bash
node --import tsx --test test/unit/remerge-packet.test.ts test/architecture/renumber.test.ts
```

The fixtures verify the merge parents, pushed SHAs, snapshot inputs, record edit and final readiness, plus refusal paths for merge conflicts, invalid filenames and invalid controls.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"REMERGE-BOT","base":"49c9d1e9bb03819dbe41ba48a250dafbad653b2c","head":"c4b8f1ad5339c9e406ddd262854a9fa2a900bbf5","changedPaths":["package.json","scripts/packet-citation.mjs","scripts/remerge-packet.sh","scripts/renumber-migrations.mjs","scripts/renumber-rungs.mjs","scripts/renumber-shared.mjs","test/architecture/renumber.test.ts","test/architecture/repository-hygiene.test.ts","test/helpers/reachability-producers.ts","test/unit/remerge-packet.test.ts"],"symbols":[{"path":"scripts/packet-citation.mjs","name":"packetRecord"},{"path":"scripts/renumber-shared.mjs","name":"gitPaths"}]}
```
