Verdict: ACCEPT
f8bcb9040ae681750e48fa951172a20ff56f00c7

Second read: 22a3e4c8a (the cure of K1) and f8bcb9040 (one test). The first read stands: ACCEPT at 26a51e276 (sentences the same in every case, other callers unchanged, corrected tests still prove the same, the 300 s option had no effect). Reading only; nothing was run or timed here.

**K1 is cured.** `requireBaseQuantity`, the offers of Customize and `laterLinkProblem` now take one walk for all links.

1. **`linkReferencePaths` gives the answers of `collectLinkReferencePaths` for every link.**
   - Declaration path: left out by the same comparison; only that exact path.
   - Retired links and retired parts: both walk them.
   - An id that is no relation: falls back to the old walk.
   - The same id twice in `relations`: one entry, filled by one walk that starts after the list is made.
   - Key order: both visit the same keys (own and enumerable), collect in a set and sort at the end, so the order of the visit cannot show.
   - A field or text whose value equals a link's id: found by value in both.
2. **Nothing stale within a call.** `linkLaterHosts` and `laterLinkProblem` do not change the design between the walk and the last question. `applyLinkLater` has its hosts before it changes anything, and its refusals walk afresh.
3. **Per-link walks left:** `projections.ts:1891`, one per OPEN link at each compile, so 100 for 100 open links; and `declare-link-later.ts:344`, one per link whose option changed in this change, for its sentence. With few open links it does not matter. With 100 on a very large design it can: at my earlier rough guess of about 0.2 s a walk (not measured) that is about 20 s beside the 63 s, under 90 s with little to spare.
   Both need only `asks`, which never reads the classification: it comes from `knownOf`, one walk kept per design. Smallest cure: a `laterLinkAsks(definition, id)` with the second half of `laterLinkOf`; both places then walk nothing per link. Follow-up, not a condition.
4. **f8bcb9040:** the pick list still has to say "Booked from" with the day and the time, now to the end of the text, so a unit that is only held, or a time said in UTC, would fail. Stricter than before.

Filed:
- `knownOf` (from S3, not from this fix) IS kept by object, while a design is changed in place. Harmless today: only `asks` uses it, and both places that read `asks` hold a finished, parsed design; `mayChange` and the refusals do not use it. One line in its comment would keep the next caller from asking `asks` of a design in the making.
- The equality test runs on five designs with every link and one unknown id. It has no retired link or double id by name; by reading, both are the same.
- From the first read: the test of `linkLaterSentences` covers only a design with no open link; two workflow-engine tests still carry the 300 s option without effect.
