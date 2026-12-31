Verdict: ACCEPT
c4fdd199fb936449b3ca9265bbc6570abf188183

The second read of OPEN-FOUR-1: only the difference da87e45eef..c4fdd199fb, which answers the six shoulds of `reviews/OPEN-FOUR-1-1.md`. By git only; I ran no suite.

## Musts

None.

## What was asked

1. **`suggestStarts` reads by `withRecordRead`.** But for the indentation, that call is the whole change to the function.
   - *Inside a press* ("Fit in", "Plan a day", a changed link) it joins the connection of the press, with the same person and the same request as the reads just before it. The questions about rights that it asks on the way go by that same connection, as they do when a record is written. So nobody waits for their own press any more.
   - *Outside a press* it is a transaction of its own, as before.
   - *On a page:* a page's snapshot can only read, and this function locks the rows it looks at, so it must never join one. It does not: the forms, the document editor and the link gateway all ask through the routing gateway, and that leaves the snapshot first (`serving-gateways.ts`, `suggestLinks` and `suggestStarts`). See should 1.
   - *What differs:* inside a press the light locks on the linked records now last until the press ends. That is what writing a record with such a link does already.
   - *A refusal:* in a whole press a refused statement ends the press and nothing is written, as for the other three reads.
2. **`staff files` looks at its account** before its settings and before any connection, by the same function and with the same home as `staff services` and `staff site`. Under `staff services` the question is asked twice with the same answer, since the child is given only its own login. The refusal names the setting and never its value.
3. **The tests.** The design of the trip test now has a link that is suggested from the trip, and a tree that holds the link to the trip. "Fit in" asks for suggestions even where it takes none (`leave`), so with either cure taken out the press of a signed-in owner is refused and the test is red. This is from reading, not from a run. The caller with no sign-in now has a rightly made form token, and the owner's own yes is sent by each who may not. The reader's test has the refusal of a second login.
4. **`staff-signin.md`** now says to load the profile first, or to leave the line out where no pictures are read. That agrees with `code-room.md`, step 4.
5. **The record** says what the code does: four reads, and one shut member shuts the set.
6. **The controls.** The function was indented anew, and controls quote text to the letter. I compared every text that the controls quote from the changed files, before and after: none was lost or doubled.

## Shoulds, nothing waits for them

1. **Say at `suggestStarts` that it must not be asked inside a page's snapshot.** Before, the function left the snapshot by itself; now only the gateway above it does. Whoever calls it past that gateway from a page gets a refusal of the database (a lock in a read that may only read). One sentence in the comment is enough.
2. **The record does not say what ran on this commit.** Its gates are those of 05549ae4f, and `link-start`, `choice-memory` and `choice-memory-rights`, which ask this very function, are not in its list. Name them for the early check of the batch, with `staff-trip-buttons` and `staff-file-reader`, or write down that they ran.
3. **No control takes out the fourth read or the one of the tree.** `of1-a-press-reads-on-its-own-connection` does it for the bookings alone. One more of the same kind for `suggestStarts` would keep it.

## Rule zero

Kept. No page, block, button, right or kind is new, and nothing that ships knows a type by name.

## For the owner

Nothing new: no function, login, right, table or migration in this difference, and nothing more opens. The reader of files, started by itself, now refuses to start where another database login is within its reach.
