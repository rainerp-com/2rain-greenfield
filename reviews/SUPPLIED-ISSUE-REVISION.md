Verdict: ACCEPT
1f2896fd2e831a51d6cfa382f7f237731256bb2e

Independent Git review of the other writer’s fixture-only change from 9568ea41a0. I built the preceding product changes, so this verdict covers only `test/postgres/bill-taken-credits.test.ts`. No tests run on this read lane.

The old fixture gave a copied change document an invocation ID with no matching invocation. The history reader requires that association. The new fixture obtains both originals by tenant, environment and invocation. A materialized selection gives the synthetic save fresh, paired IDs. It requires one inserted document, keeps the original policy inputs and still describes a no-op revision. The checks for both retained phrases, newly described goods, changed quantities and price, and the disclosure when words are set aside remain intact.

No runtime path, right, function or grant changed. Hosted rerun still needed.
