Verdict: ACCEPT
26a51e276e6538f1c40234f8da1ddb639bba8600

Read: `git diff 0802053dc 26a51e276` (5 files) and, for question 4, `packages/customization/src`, `packages/canonical-model/src` and the compiler since 9eba30306. Reading only; nothing was run or timed here.

1. **The approver's sentences are the same in every case.** A sentence comes only from a link whose `now` differs between the two designs, and `now` is set only by a live "may be changed later" action. A link open on neither side was null and null before, and said nothing.
   - Gains the option, or stages or rights change: it is in `told`; same comparison, same order.
   - Loses it: `told` through the old design, and listed in the new one under the same condition as before.
   - Loses it and is fixed by another part in the same change, or the link is retired: no sentence, before and now.
   - Still open, only what it asks for changes: no sentence, before and now. Still open and fixed by another part: refused earlier by `laterLinkProblem`, which this diff does not touch.
   - Stage names, role names and "Access change" are read from the whole design, not from the list that was cut.
2. **Other callers: unchanged.** `applyLinkLater` and `linkLaterOffers` pass no second argument, and the new line does nothing without one.
3. **Tests: still prove the same.** `tasks-refused` still asks for who, when and the step it was refused at, and is stricter than `.*`. `sales-tax-clicks` still asks for the date, Yes, the person and the moment. The option in `proof-world.ts` had no effect: `openCustomizeService` hands it on as an option, and `runSandboxRequest` takes the smaller of 300 s and 90 s.
4. **Yes, the same walk is left in two places.** Neither runs once per link at every change, so neither holds up this fix.

**K1 (follow-up, soon): one walk for all links.** `laterLinkOf` still reads the whole design once per link (`collectLinkReferencePaths`). What is left:
   - (a) `requireBaseQuantity` (`apply/item-flow.ts:370`, also used by `lifecycle-receive.ts:280`) builds ALL Customize offers to read one of them. Since this batch that includes `linkLaterOffers`, which asks every link. It runs in the sandbox, under the 90 s, for a change with "lines count toward stock planning" with a unit, or a receipt without entered units.
     Estimate, not measured: the fix saved 70 s over two designs, so about 35 s for each such part on a design of that size. Example: a company that large adds a "Blue crate receipt" to a change that takes 63 s: about 98 s, refused as too slow.
   - (b) Each OPEN link is still walked about three times at every change (`apply.ts:496`, `compiler.ts:1389`, `projections.ts:1891`). Few links: nothing to notice. A company that opens most of its links comes back towards the old time.
   - (c) The same offers are built at the first opening of Customize after each go-live (`readOffers`, kept afterwards), in the serving process, and by the assistant after each earlier part of a draft.
   Smallest cure: in `link-later.ts`, `knownOf` collects the paths of every link in one walk, and `laterLinkOf` classifies from that. It must give the paths of `collectLinkReferencePaths`: `linkUses` skips retired parts and names conditions differently, so it cannot simply be reused. This heals (a), (b) and (c).
   Owed with it: one test that old and new give the same classification for every link of a large design, and one that counts the walks.

Looked at and in order: `startedLinkProblem` (one walk, only with a starting value), `settleKindRules` (leaves at once without a kind), `slotKindChangeSentences` (per booking role, like its pause and stop siblings), `bindLinkChangeTypes` (only with an open link), `hiddenWith`, the paper names and the stock cost words.

Filed:
- The new unit test covers only a design with no open link. One with one open link among many would prove that the others are not asked.
- `workflow-engine-fact.test.ts:224` and `workflow-engine-transition.test.ts:59` still carry the 300 s option without effect.
- 63 s of 90 s leaves little room on a slower machine.
