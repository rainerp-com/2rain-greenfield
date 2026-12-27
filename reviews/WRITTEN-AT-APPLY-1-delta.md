Verdict: REVISE
1cb5bd3e327d99c0bc482a6828b3c270d4a3aa44

By reading only; nothing was run. The cure that was ordered is right and complete. What blocks is the point the record itself files as "BLOCKS AN UPGRADE": the same harm as last time by another road, in the same function, and it reaches further than the record says. **It is older than this packet** (the same on b0d18ddb2 and on main), so merging makes nothing worse. If you give it a lane of its own instead, that lane must land before the next change of the shipped application reaches any company; then this packet can be accepted as it stands.

## Blocking

**1. The upgrade replay leaves out two steps that every save does. A company that asks by kind can be locked out of Customize for good, and rights given by name only are opened to full roles.**

`applyCustomizationPatches` runs `settleKindRules` and `keepByNameFamilies` after every member (packages/customization/src/apply.ts:385, 388). `replayCustomizationPatches` (packages/customization/src/upgrade-replay.ts:938, after `applied.push(destinationPatch)`, :1213) runs neither.

- **Example A, locked out.** Crane Hire books a "Crane" by name on an order line, only while the line is "Agreed", and lets a line ask for "2 of the kind Mobile crane". At every save the asking takes over the limit "Agreed" (`settleKindRules`, booking-slot-kind.ts:535; `writeKind` itself takes it off and leaves it to that step). At the next platform upgrade it does not. The compiler then compares the two and refuses (packages/canonical-model/src/booking.ts:881, `if (asking && rules(asking) !== rules(hold))`). The same with "must match" (eligibility) and with "give back before leaving the stage". The upgrade is refused every time, and every draft with it ("approve and activate the pending platform upgrade before drafting another change", customization-service.ts:7857).
  Without such a limit the upgrade passes, but nothing copies the "Change dates by kind" button and the hours taken from the line's dates (`settleKindPage`). The compiler check I read does not look at the page.
- **Example B, rights opened; no booking needed.** The record says this only of a design that asks by kind. It holds for any marked record type. A workshop marks "Repair order" as given by name only. A week later it adds a line table, an action, or stock taken from the lines. Live, the new rights are born marked. After the upgrade they are not: "Take" and "View" of the stock slips of repair orders belong to every role with all permissions. The approver can read it in the difference ("no longer given by name only"), but the only other choice is to stay locked. Nobody gains at go-live; the next person given the role "Office, everything" does. The existing control `lcr4-born-marked` (LABOUR-COST-1) proves the harm when that same line is missing from a save.
  The next save marks them again (it runs over the whole design), so the gap lasts from the upgrade to the next change.

**Cure (small, no list).** One exported function beside `applyOne` that does both calls. The loop in apply.ts uses it; `replayCustomizationPatches` uses it on `trial` right after `applyOne` succeeded, and on `original` right after its `applyOne` was not refused. Then the two loops cannot drift apart in this again.
**Test.** Two chains through `assertSameBothWays`, which since this difference also asks the upgrade: `KIND_STEPS('stop')` of test/helpers/kind-count-steps.ts, and a record type marked by name that gets a line table and a stock link afterwards. Both should be red today. No new control needed.

## The four questions

**1. Is the old blocking point cured? Yes, for everything that goes live through today's code.** `madeAsRecorded` (apply.ts:816) sits inside `applyOne`, so a save and an upgrade ask the same thing. On the same base a rule or class taken off later is made and taken off in the same order as it was live, so what was drafted in between finds it. Followed by reading:
- a limit opened and then the class, in two changes and in one;
- a block on the class, taken off, then the class;
- a restriction on Overbook and then a changed plan; a restriction lifted and then the class;
- a plan beside a status and a condition, taken off in different orders;
- a class made, taken off, made again.
The place a rule adds to the availability read and takes away again now comes out the same too; before, the upgrade never made it. `created` (upgrade-replay.ts:1122-1126) rightly leaves out only what is taken off later; a class declared again is still checked for a collision. On a refusal nothing is half written (a copy is made first).

**2. Does passing over hide a real refusal? No protection that is live is lost.** Only a declaration that a LATER change takes off is passed over. The one that is live (the changed plan, the new block, the present limit) is never in `retiredRules` or `retiredClasses`, is made in full, and refuses loudly. `limitBookingStates` is no longer passed over at all, which is stricter than before. What stood on a passed-over class is a conflict, not silence.

**3. What is filed.** The missing two steps: blocking, above. "The new base no longer carries a class that was taken off, and a limit in between is a conflict": harmless for now, because it needs us to remove a shipped record type, list or right that a company used; it is said at the upgrade, and it was so before. The other filed points were there at the last read or are not about the replay.

**4. Tests, private lists, RULE ZERO.** No test weakened: `assertSameBothWays` asks more, two cases were added, none removed. The changed control only follows its line; same claim, same failure. `openedClassLimits`, the private list, is gone. `madeAsRecorded` names the three booking declarations that have a removal; that is their mechanism, not a page or a form. RULE ZERO: nothing touched.

## Filed

1. **A set saved BEFORE this packet with the removal last.** Then the whole chain was made without the class, so one set could say "book Crane type by name" and after it "take the class off". Now the class is made at the upgrade, and the first member meets "is booked by class; a type is booked either by class or by named record, not both" (booking-slot.ts:686): refused. At 9f22006e1 it passed. No form I read writes this order (the plan and status forms take off first), and today's code refuses such a set when it is saved. Before the first deploy, run the upgrade once over the changes of every company that exists.
2. **A passed-over declaration, and then its removal, can take off something of OURS.** If the shipped application ever brings a plan on the same record type itself, the company's older plan is passed over, and its removal then deletes `resourcePlan` from every booking of that type without comparing (booking-take-off.ts, `if (booking.overbook === undefined) delete booking.resourcePlan`); a class likewise by ID (`takeOffBookingClass`). No shipped design has a booking today. Cure when it does: a removal whose declaration was passed over does nothing.
3. `assertSameBothWays` runs the upgrade without origins, so the "older design" half (`original`, `bindings`, `created`) is not asked for the new pairs. One run with `{ patchId, differentBase: true, parent: source }` for the first change, as in test/helpers/reworded.ts, would do it.
4. The comment at booking-slot-kind.ts:533 names a compiler function `kindRulesDiffer` that does not exist; the check is in `bookingDeclarationProblem`.
5. The gates in the record are of 9f22006e1. The wide unit, compiler and integration runs on this code were still running when it was written; they are owed before the join.

## Not read

The PostgreSQL tests and migration 0380 (not in this difference); the other parts of the lane, already read at 9f22006e1; `declareBookingSet` and `declareBookableResource` beyond how they are passed over; the web pages. I did not check the record's count "7 permissions live, 2 after the upgrade", only that the mark is lost.
