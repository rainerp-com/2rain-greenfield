# RECORD-FOLLOWS-1 — A linked record that follows: made, moved and called off with the first one, in the same press

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51891070960
Branch `packet/RECORD-FOLLOWS-1` from f55ba1a51 (batches 271 and 272 joined). Critical by content: records, rights. No migration, permission, grant, role, account or tax rule. Operation reader 238 (234 in the lane). Review: ACCEPT at 012fcc3d0; joined in BATCH-274. Slice 1; slice 2 (one list of jobs for delivery AND collection) follows once slice 1 is accepted.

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
**Doors:** create, Save, restore and stage actions of the first record, the record above it and its lines; an action with steps and what its steps move or make; a button that makes a first record, also as a line of what it makes; "Fill lines from"; each record a press opens. The page asks on the record's form, on the confirmation of an action (a board's too) and in the form of an order: a yes for each line, and it says what is saved already. Assistant, API, file, automation, and a booking that changes its owner's dates: refused in words with the way, only when a follower would really change. Release verification runs each operation by itself.
**A press that posts** (Receive stock, Finish, Issue, Void, goods that leave with their arrival): its yes is bound to the figures it posts and its commit is the ledger's, so nothing else is done in it and it is never stopped. With the result the person reads what is left to do: "An Inspection is needed now, and is not made by this. Press “Plan inspection”".
**Not seen:** where a record that belongs to it may not be read by the person, one sentence for the press, the same whether it is planned, started or billed; refused, or gone on with, as the company chose.
**Limits:** 100 first records under one header, only those in the stages of the rule and with a date, and only when the press can change their answer; 60 deeds in one press. Both are said in words. A press that loses a lock is tried once more, then says "Try again".

## Refused in Customize, in words
A circle; a fourth level; a button that works more than once, for each line or does not copy the date; a stage in which the button does not work; an action that asks for a value, an approval or does other steps; a day worked out from a date with a time; changes of either type that wait for an approval, in both orders (an approver would not read what follows); a stage in which the follower cannot be edited. A record above that all companies share. A stage that something enters or leaves while nobody presses that record: a customer's answer by a link (both orders), money recorded on another page (all three owed stages, or none), a button that makes or takes back a slip. The first stage of a document that a button or price plan drafts. A line carries only a button that makes one record, once.

## Not in it
A date with a time, and so the dates of a booking: a hire types its stop day in a field of its own (Customize says so). Two followers of one type (slice 2). Followers of built-in types. A follower whose own rule refuses stops the press with that rule's words.
**Closed in the real sign-in:** the kind stands in "after its own review" (`staff-review-kinds.ts`); a kind on no list is refused by the database already, so `staff_member_closed_part` needs no row.

## Controls (`test/evidence/RECORD-FOLLOWS-1.expected-red.json`)
`follows-own-right`, `follows-unseen-not-told`: permissions, the only one of the five areas it touches. The second now meets a planned and a started one.

## Code review: REVISE at a5c448624, four points, repaired
1. Doors: as above. Found while testing it: the stage of a type that only engines move (an invoice) was not read at all, so a rule on it did nothing; it is read now. 2. Shared record above: refused, not offered. 3. Limit: as above. 4. Rights: one neutral sentence.
Also put right: the assistant's word `button` meant two things (now `madeBy`); an action to which a company rule adds a step no longer counts as a plain one; the lists of merge, readers, tour, language coverage and the upgrade replay name the part.
To mind: 3 (a lost lock) is done; 2: "Save and place" now says the refusal in words; 1 and 4 stay as the review left them.
At the join (BATCH-274): a line carries this button and the one that gives unused time back; without any right on the type, the neutral sentence also where none is there yet; what is left to do is read after “Save and place” and where the record is withheld; a LINE that is removed calls off what follows it in the same yes, or stays; the press no longer locks the first record before its keys.

## Gates
On the last code (Node 22.22.2, PostgreSQL 16 in the sandbox): types, lint, format, `regen-shared --check` green.
- PostgreSQL, own: record-follows 9, -people 5, -steps 5, -doors 5, -billed 1, -posting 1, -clicks 5 (Chromium): all pass.
- PostgreSQL, neighbours, run before the last rename in this part's own change: line-fill 1, line-fill-member 1, line-fill-append 1, logic-block-line-fill 1, delivered-unit 24, direct-delivery-doors 11, customer-link-decisions 30, step-list 8, step-posting 7, part-pairs-order 5, linked-step-return 7: all pass.
- Unit: every file ran, in two halves while the last commits were made; the files those touched ran again at the end. Red here and at f55ba1a51 too, not ours: `customization-two-stage-draft` (the short list is over its limit by 120 bytes there, and this part adds 201: for the join), `inventory-definition`, `g16-linked-reads-s2`, `staff-review-kinds`, `steps-that-stay`.
- Compiler and integration: pass. Architecture: the sandbox cannot run three of `dependency-boundaries`, one of `repository-hygiene` (they need Docker) and two of `test-lock-observability` (they need a user who is not root).
- Both controls red and restored.
- Not run: the whole matrix, `check:language-coverage` (needs a whole run), the other PostgreSQL files. No migration, so no new database picture.

## Decisions
- A press that posts tells and does not do: joining it to the posting would widen the commit and the locks of stock and ledger.
- Where the company chose "refuse", a person who may not see what belongs to a record cannot change its date, also when that one is started: a difference would tell them.

## Filed
- An invoice without a name of its own is called by its first text, here the currency (`sourceTitleFieldId`).
- A repeated request answers "done" without its sentences. An archive of a record of its own is refused while its follower is there and names the type, not the record.
- The words use the owner's own names ("Collection for 12 June"): a type named in the plural reads as one.
- An automation that makes a first record stops, with the words in its run.

## Test it yourself
1. Customize: on an order's Line add a button "Plan collection" that makes one Collection and copies "Stops on" into "Day". Then "A record that follows": choose that button, both dates, "Order: Confirmed", and Call off. Publish.
2. Confirm an order, open its form, give a line 12 June in "Stops on", Save. You read "Collection for 12 June 2031 is planned" and nothing is saved yet. Confirm.
3. Change it to 15 June: the same collection moves. Start the collection, then change it to 18 June: it stays on 15 June, and the page says so.
4. "Back to quote" on an order with one planned and one started collection: the page says which is called off and which stays.
