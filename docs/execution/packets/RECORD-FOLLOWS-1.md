# RECORD-FOLLOWS-1 — A linked record that follows: made, moved and called off with the first one, in the same press

Status: BUILDING
CI tier: pending full
Branch `packet/RECORD-FOLLOWS-1` from f55ba1a51 (batches 271 and 272 joined). Critical by content: records, rights. No migration, permission, grant, role, account or tax rule. Operation reader 234 (provisional).

## Looked first: what the parts of today already do
- **A stage makes the record:** an action also presses a button that makes a record (STEPS-1, `makeRecord`), with the person's own right, a review and one commit. "Reaches Painting and Assembly is there" can be set up today, once.
- **Missing:** (a) a date that is given or changed by Save makes nothing; (b) nothing moves the date of the made record: `setField` writes today's day or a fixed value, never the first record's own date; (c) a step follows a link of the pressed record, so it cannot reach the record that links BACK to it: nothing calls the made one off; (d) the same stage reached again: the button refuses ("already raised one") and stops the move; (e) the header going back does nothing to what its lines made.
- **Reused as it is:** the button (its copies, its link back, its own permission, "once" with 0274/0308), Edit and the stage actions of the second type, `runTogether`/`rehearseTogether`, the step locks, `isCalledOff`/`firstStageOf`.

## Design (at most 40 lines)
**What the owner reads in Customize, "A record that follows":** *When a [Hire line] has a date in [Stops on] (and/or is in the stages [..], and the [Order] it belongs to is in the stages [..]), one [Collection job] is made by the button [Plan collection]. Its [Day] follows. It is called off by [Call off], and taken up again by [Plan again]. Without the right: [stop] or [go on and say so].*
**Stored:** one optional list `recordFollowers`; an entry names the button, the date and the follower's date, the stages, the link above and its stages, the two actions of the follower, and the choice about the right. Without the list a design keeps its bytes. Nothing is stored per record: the link back is the relation, the once-store keeps "one".
**When:** only when a press changes the answer to "is it needed, and for which day" of a first record. The answer is read before and after the press inside its transaction. An older record is not touched because the rule went live.

| Before the press → after | The one that stands | What is done |
|---|---|---|
| not needed → needed | none | called off before and "taken up again" is named: that one again; else the button makes one |
| needed → needed, other day | first stage, not billed, on the old day | its date moves (its own Edit) |
| the same | started, billed, or on a day a person chose | left alone, and named |
| the same | none any more: a person called it off | nothing is made, and it says so |
| needed → not needed | first stage, not billed | called off (its own action) |
| the same | started or billed, or no action named | left alone, and named |

**Started** = not in the first stage (`firstStageOf`); **called off** = `isCalledOff`. Never from a name or a shape.
**How:** the gateway's one door (`invoke`) wraps a press that can matter: locks (press key, release, button keys, company, number series, then rows in the one order of the steps), the answers before, the ordinary press, the answers after, then each act through the ordinary door of its own operation, under a request of its own, with the person's own right. A follower may have a follower: the same function on what was made or changed, three deep; the compiler refuses a circle and a fourth.
**The yes:** the press is run and undone first; what it does to followers is a list of sentences with a digest. The page shows them, and the confirmation does exactly that or nothing ("changed since you read it"). A press that changes no follower asks nothing new.
**Doors:** create, Save and stage actions of the first record, of the record above it and of its lines; an action with steps, and what its steps move; the button that makes a first record. Pages ask on the record's own form and on the action's confirmation. Every other door (board, table editor, assistant, import, automation, a booking that changes its owner's dates) refuses in words with the way: "do it on the record's own page". Nothing runs by itself.
**Refused, in these words:** no right: "You may not make a Collection job, and Hire line needs one for 12 June 2031. Nothing was saved. Ask somebody who may." · two stand: "2 Collection jobs belong to this Hire line; neither is changed." · changed meanwhile: "Something changed since you read this. Read it again." · in Customize: a circle, a fourth level, a button that can be pressed more than once, makes one for each line or does not copy the date, an action that does not start in the first stage or does not lead to a stage that is called off.
**Left out:** a date with a time; several first records on one follower; two followers of one type (delivery and collection as one "Driver job"): Customize allows one button from a type to a type, so they are two types here; followers of built-in types; a follower that waits for an approval (its own refusal is shown and nothing happens).
**Closed in the real sign-in:** the kind stands in "after its own review" (`staff-review-kinds.ts`); a kind on no list is refused by the database already, so `staff_member_closed_part` needs no row.

## Test it yourself
Written with the code.
