Verdict: REVISE
2870fe2b8270fc17eb61d3193c21e1be3331b3be

Read: the difference from 50c28087df: the cures of slice 1, then slices 2 and 3. Git only, nothing run. Two small musts, one in slice 1 and one in slice 3. Slice 2 has none.

RULE ZERO: held. No type, page or trade is named in the code. The two new lists are ordinary engine sources, Pause and Undo are acts of the step catalog, and the word on a draft stands on every type alike.

# Musts

## Slice 1 (what is harmless)

M1 and M2 of my last read are cured. M3 is cured for moves and buttons, but one way round it is left:

**S1-1. A rule that is asked when ANOTHER record is saved is still opened by an app.**
- Where: `gateIds` in `app-alone.ts` leaves out every rule that is bound only to saving, because "it can only refuse". That is true for the app's own record. But a rule may look through a link at a field of another record (operand `path`, `formula-validation-schema.ts`).
- Example: "A delivery is saved only when 'Checked' on its order is Yes." An app that may make orders alone can write Checked = Yes in a new order. The colleague who makes the delivery is then not stopped, and nobody checked. It is the harm of M3 by another way. On a record that is there it is closed already (`worksWith` must be empty); only a new draft is open.
- Cure: in `gateIds`, also take the fields that a save rule reads through a link, with what they are worked out from. Not where the rule is only on the lines of that same record (a line that reads the currency of its order), or every order would ask.
- Test: a rule on saving a second made-up type that reads a yes-or-no field of the first through a link; that field is gone from the create of the first, the other fields stay. One control.

## Slice 2 (Do)

None.

## Slice 3 (how many a day, the stop, what apps did)

**S3-1. "What apps did" shuts when it is needed most, and Undo with it.**
- Where: the source `did` (`program-source.ts`) has `limits: { rows: 50_000 }` and always reads the last 90 days of all apps together. Over that limit the whole list is refused (`SOURCE_LIST_TOO_MANY` in `engine-source-list.ts`), and the buttons stand on its rows.
- Harm: with "no limit" (what an empty answer means) a stolen key can make 120 changes a minute, so about 7 hours fill it. An honest app with about 560 changes a day fills it in 90 days. From then on the owner can neither see nor take back anything, up to 90 days long. The record says "not tried: a list with tens of thousands of changes".
- Cure: use the block that is there, `reaches` on the column "When", with a few days to start and 90 at most, and hand the period to `program_did_read`, so that the database cuts and not the page. One day of one app alone can hold about 170,000, so the list also needs a way out inside a day: narrowed to one app and a part of the day, or the newest 50,000 with a sentence that says older ones are not shown. Never only a refusal.
- Test: more than 50,000 acts put in by one statement; the list opens, says what it leaves out, and Undo on a row of it works. One control.

# What was asked

- **Somebody with a stolen key** can read what the owner signed, make drafts within the signed acts and fields, add lines to drafts that this app made and nobody touched, and change words and dates on drafts (on a type without stages: fields that nothing reads). Two calls at once, 120 a minute, and the number a day where the owner chose one. The owner is told on every page above 50 changes and five times the ordinary day, with Pause beside it. A person takes each draft further, and reads "Nobody has checked it" before that.
- **A guessed key**: 32 random bytes, kept only as a digest. A wrong key, a wrong address and an app that is off get one answer. Wrong tries are counted for the owner and cannot lock the app out.
- **What a key can never do**: post, move to another stage, approve, archive, change stock, a right, a setting or the design, sign in, open a page, name a person or a company. Held three times: the gateway takes only an act with its line in the design; the login has no right to write a table but the trail row (compared in the snapshot); every other table refuses that login by a trigger. The commit refuses an act that is not whole.
- **Companies apart**: the company comes from the call the front wrote, never from the message. A record of another company, one that is not there and an act not given read the same. A link to another company's record reads as an unknown one. Tried in the tests.
- **Twice, two at once, a stop in the middle**: one key, one record. The first answer comes again, after the rights of today are asked. Two at once make one. A lost answer is told as "we do not know", and the same key settles it. Number and day count are under locks.
- **What is written down**: each act has a trail row, a history, an event and a row in `connection_acts` that name the app and no person. Refusals are counted by hour and kind, with the last thing asked. Reads that went well are not kept one by one, as ruled in DOOR-1.
- **Ending a key**: it holds from that moment. An act under way is asked once more at the commit and leaves nothing. Tried.
- **Prices and amounts**: the ordinary gateway works them out. Without the right to read the price lists the act asks instead of giving another price in silence. Compared with a colleague's line in the tests.
- **Staff**: their way of saving is not changed. One more small question on a record's page and before a move, only where the design lets an app make such a record.
- **Controls**: the ones I read turn red for the reason they name. The change in ci.yml only moves lines.

# Shoulds

1. **Slice 2, old value of a new record.** `program_act_close` does not compare `oldState` where the record is new, so a taken-over part could write "it was X before" in the history of a new draft. The record says it can leave no false one. Cure: on a new record the old value has to be empty. One line and one case in the test.
2. **Slice 3, a colleague's line.** `program_unchecked` looks only at the documents of the record itself, but its comment says "or added a line". After a colleague added a line to an app's order the page still says "Nobody has checked it", and Undo takes the header for untouched. Lines that hold their header back stop the putting away; a line type that only keeps its reference does not. Cure: ask the lines too, as `program_act_write` does with `onlyOwn`.
3. **Slice 3, Undo of a change** takes the first change action of the type in the design. A type with two gets "has no field any more in your design", which is not true. Take the act that the app used, and another only if that one is gone.
4. **Slice 3, Undo of a change** compares only the fields the app wrote. If a colleague changed another field since, it is undone all the same. That is fine, but the sentence "one that somebody worked on since is left as it is" promises more. Say "where somebody changed the same field since".
5. **Slice 3, a flood** is taken back 50 at a time. Tell the owner that, or join it to the bulk changes when they are there.
6. **Slice 1, approval by amount.** Where a company lets a field of the record decide who approves, an app may write that field in a new draft. The person who moves it on sees it, so it is no must; say it in the yes, or let that field ask.

# The owner's list

Compared with the rights in the snapshot: complete. No new login. The front got nothing.

- The part that answers got nine functions (`program_act_stand`, `_open`, `_number`, `_days`, `_write`, `_close`, `_answer`, `trusted_tenant_id`, `trusted_environment_id`) and no right on any table.
- The pages got `program_did_read` (the owner alone), `program_unusual_read` (the owner and who manages connections) and `program_unchecked` (the name of an app on a record that is open already). `program_app_role_put` got the number a day.
- Two tables that nobody may touch directly: `connection_acts`, `connection_act_days`.
- To say in plain words beside it: an empty number means no limit, which is up to about 170,000 changes a day from one key.
- What a taken-over part could do is told honestly in slice 2, but for should 1.
- Nothing is open: no command starts the door, it has no address, and no role for an app can go live in a signed-in store.

In one paragraph: an app can now make drafts by itself, only the kinds and fields the owner signed, and never anything that counts at once. A stolen key makes drafts, not bookings, and is ended in one press. Two things are to be cured first: an app could tick a "Checked" box that lets a colleague's next paper through, and the list that shows what apps did closes itself when there is too much in it.
