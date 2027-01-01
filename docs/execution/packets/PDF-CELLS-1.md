# PDF-CELLS-1 — measure repeated values once per paper table

Status: BUILT
CI tier: pull request

## For the owner

A table with the same reference on hundreds of lines can take too long to
download. The renderer now remembers how tall that reference is in that
table. A new table starts fresh. The page, file and time limits stay the same.

## Boundaries and evidence

The same calculation works on any table. No special types or new permissions.
The cache holds up to 256 body values. The renderer still wraps longer words,
accents and line breaks, and measures bold headings on their own.
The old and new renderers produced identical bytes in nine comparisons on
A4 and Letter, including page breaks and more than 256 distinct values.

Run 53137544912 hit the render deadline and the limit for unit part 11.
Parts 1 and 10 also ran out of time or failed the timed example in other joins.
The nine large file examples completed on a quiet worker, with timeouts
observed under contention. The timed test has its own runner in both workflows.
Seven large unit files share a new part. All 839 existing unit paths still run
exactly once. No test assertion, deadline or gate changed. The independent
read covers both workflow changes and the renderer at 221392e1e7.

Run `corepack pnpm test:unit:core:13` to check real paper limits and
`node scripts/regen-shared.mjs --check` to verify the generated commands.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "PDF-CELLS-1",
  "base": "938b4a64370d02d4517141671067e6048423c9bd",
  "head": "221392e1e7b3284e0e0ffdde56a0a74204081cd5",
  "changedPaths": [
    ".github/workflows/ci.yml",
    ".github/workflows/evidence.yml",
    "package.json",
    "packages/postgres-provider/src/document-pdf-worker.ts",
    "scripts/unit-parts.mjs",
    "test/architecture/evidence-on-demand.test.ts",
    "test/architecture/repository-hygiene.test.ts",
    "test/helpers/reachability-producers.ts",
    "test/unit/unit-parts.test.ts"
  ],
  "symbols": [
    {
      "path": "packages/postgres-provider/src/document-pdf-worker.ts",
      "name": "renderSource"
    },
    {
      "path": "scripts/unit-parts.mjs",
      "name": "placeNewFiles"
    },
    {
      "path": "scripts/unit-parts.mjs",
      "name": "partProblems"
    }
  ]
}
```
