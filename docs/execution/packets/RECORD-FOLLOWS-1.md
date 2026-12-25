# RECORD-FOLLOWS-1 — A linked record that follows: made, moved and called off with the first one, in the same press

Status: BUILDING
CI tier: pending full
Branch `packet/RECORD-FOLLOWS-1` from f55ba1a51 (batches 271 and 272 joined). Critical by content: records, rights. No migration, permission, grant, role, account or tax rule. Operation reader 234, shards 540 to 544 (provisional). Slice 1; slice 2 (one list of jobs for delivery AND collection) follows once slice 1 is accepted.

## Looked first: what the parts of today already did
- **A stage makes the record:** an action also presses a button that makes one (STEPS-1, `makeRecord`), with the person's own right, a review and one commit. "Reaches Painting and Assembly is there" could be set up, once.
- **Missing:** a date given or changed by Save made nothing; nothing moved the made record's date; a step follows a link of the pressed record, so it could not reach the one that links BACK to it and nothing called it off; the same stage again refused ("already raised one") and stopped the move; the header going back did nothing to what its lines made; a line could not carry the button at all.
- **Reused as it is:** the button (copies, link back, its own permission, "once" with 0274/0308), Edit and the stage actions of the second type, `runTogether`/`rehearseTogether`, the locks of the steps, `isCalledOff`.

## Design (as built, after the design review)
**What the owner reads in Customize, "A record that follows":** *One [Collection] is made by [Plan collection] when a [Line] has a date in [Stops on] (and/or is in the stages [..], and the [Order] it belongs to is in [..]). Its [Day] follows. It still follows while it is [Planned, Scheduled]. It is called off by [Call off], [Drop], and taken up again by [Plan again]. Without the right: [refuse] or [go on and say so].*
**Stored:** one optional list `recordFollowers`, each entry by its button. Without it a design keeps its bytes. Nothing is stored per record.
**When:** only when a press changes the answer to "is it needed, and for which day" of a first record, read before and after the press inside its transaction. A record is not touched because the rule went live.

| Before the press → after | The one that stands | What is done |
|---|---|---|
| needed now (also: never made before) | none | the button makes one |
| needed again | none, but one was called off | "taken up again" is named: that one, and it gets the current day; else a new one |
| needed again | one, still following and not billed | it gets the current day |
| needed, other day | still following, not billed, on the old day | its date moves (its own Edit) |
| needed, other day | on a day of its own | left alone: "is on 14 June, not on 12 June", and where to change it |
| needed, other day | none: a person called it off | nothing is made, and it says so |
| any | started, or billed | left alone, and named; the save goes on |
| no longer needed | still following, not billed | called off by its action for that stage; with none named it stays and is named |
| any | two made by hand | neither is changed, and it says so |

**Which one follows** is asked in one place (`followersOf`): what the button made, by the once-store; only where none of that stands, one made by hand, by its link. **Started** = in a stage the owner did not tick (the form proposes the first one); **called off** = `isCalledOff`.
**How:** the gateway's one door (`invoke`) wraps a press that can matter: the locks (stock, press key, release, the keys of the buttons and of the action's own steps, booked diaries, company, number series, rows), the answers before, the ordinary press, the answers after, then each deed through the ordinary door of its own operation, as a request of its own, with the person's own right. A follower may have a follower, three deep; a circle and a fourth are refused.
**The yes:** the press is run and undone; its sentences and their digest are shown; the confirmation does exactly that or nothing. What is only left alone needs no yes and is told with the result. The same press again is answered as done.
**Doors:** create, Save, restore and stage actions of the first record, the record above it and its lines; an action with steps and what its steps move or make; a button that makes a first record. The page asks on the record's form, on the confirmation of an action (a board's too) and in the form of an order: a yes for each line, and it says what is saved already. Assistant, API, file, automation, and a booking that changes its owner's dates: refused in words with the way, only when a follower would really change. Release verification runs each operation by itself.
**Limits:** 100 first records under one header, 60 deeds in one press, both said in words.

## Refused in Customize, in words
A circle; a fourth level; a button that works more than once, for each line or does not copy the date; a stage in which the button does not work; an action that asks for a value, an approval or does other steps; a day worked out from a date with a time; changes of either type that wait for an approval, in both orders (an approver would not read what follows); a stage in which the follower cannot be edited. A line carries only a button that makes one record, once.

## Not in it
A date with a time, and so the dates of a booking: a hire types its stop day in a field of its own (Customize says so). Two followers of one type (slice 2). Followers of built-in types. A follower whose own rule refuses stops the press with that rule's words.
**Closed in the real sign-in:** the kind stands in "after its own review" (`staff-review-kinds.ts`); a kind on no list is refused by the database already, so `staff_member_closed_part` needs no row.

## Controls (`test/evidence/RECORD-FOLLOWS-1.expected-red.json`)
`follows-own-right`, `follows-unseen-not-told`: permissions, the only one of the five areas it touches.

## Filed
- A repeated request answers "done" without its sentences. An archive is refused while its follower is there and names the type, not the record.
- The words use the owner's own names ("Collection for 12 June"): a type named in the plural reads as one.
- An automation that makes a first record stops, with the words in its run.

## Test it yourself
1. Customize: on an order's Line add a button "Plan collection" that makes one Collection and copies "Stops on" into "Day". Then "A record that follows": choose that button, both dates, "Order: Confirmed", and Call off. Publish.
2. Confirm an order, open its form, give a line 12 June in "Stops on", Save. You read "Collection for 12 June 2031 is planned" and nothing is saved yet. Confirm.
3. Change it to 15 June: the same collection moves. Start the collection, then change it to 18 June: it stays on 15 June, and the page says so.
4. "Back to quote" on an order with one planned and one started collection: the page says which is called off and which stays.
