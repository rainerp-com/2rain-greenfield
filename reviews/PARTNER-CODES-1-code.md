Verdict: REVISE
7f03a09d458674cadea969c90a12dde519dd8b30

Read with git only, against 59997560e1. Nothing was run; every example is worked out from the code. All names are invented. Two musts, both small and local. The rest of the block is sound.

## Must

1. **A scan on a saved record does not know its partner, and takes another partner's thing without a word.**
   The page tells a scan which partner it has by its open boxes (`namedHere` in `scan-client.ts`, every `data-takes`). Once a record is saved its links are no boxes any more (`document-editor.ts`: `headerFields` leaves `headerRelations` out for a saved record; a box that is fixed has no `data-takes` either). So nothing is sent, `answerScan` asks with no partner, and that means the codes of all partners.
   - Values: Ada calls Bolt "4712"; Bo has no "4712". A saved crate for Bo, one more thing is scanned: "4712". One answer, so no question: a line with Bolt is added. The note reads "Bolt: line 3, How many 1, added." and never says "at Ada".
   - The same crate before its first save answers "is not on any record you can open", and 4712 typed in a line of the saved crate finds nothing (`namedBy` reads the saved links). Only the scan is wrong. Claim 2 says the partner is whatever the line, "else its record", names; here that is not so.
   - A pop-up over a saved record has the same gap: `namedHere` looks only inside the pop-up.
   - Cure: `answerScan` already gets the address of the page and reads its record (`pageScannedOn`). Add `partnersOf` of that record for each partner type the form does not name itself, as `opening-acts.ts` does. Where no partner is known at all, let the note say whose code it was ("Bolt, 4712 at Ada").
   - Test: a scan on a saved crate for Bo of a code only Ada has takes nothing; of "4711", which both have, it takes Bo's without a question.

2. **An issued bill that is made again can print another code, or none.**
   Claim 6 says "on an issued bill the last one before it was issued". The rows are looked for as they stand today: `codesOfThing` leaves archived ones out and goes by today's links. Only then are those added after the Issue dropped.
   - Values: Ada has "4710" and, added later, "4711" for Hinge. A bill is issued and prints 4711. Later 4711 is archived and "4712" is added, the ordinary way to replace a code. The bill made again prints 4710, a code it never had. Without 4710 it prints nothing. Neither is said to anybody.
   - The other way: a row moved from Bolt to Hinge after the Issue was added before it, so its code prints beside Hinge as if it had been so that day.
   - Right already: a code added after the Issue is not printed, and a code whose text was changed later prints its old text.
   - The kept first file is not touched. But every other linked name on an issued paper stands as on that day, archived ones too (PAPER-NAMES-1), and no test here issues a bill with a code.
   - Cure: on an issued paper read archived rows too, leave out those archived before the Issue, and take the two links as they stood then from the change documents. If that is too much, refuse in words when a row was archived or moved since. Papers without an Issue stay as they are.

## The six questions
1. **A wrong thing.** Apart from must 1, no. 4711 with Bo named gives Bolt, with Ada Hinge, with nobody both, each with whose. A thing of our own named "4712" and Ada's 4712 are both shown in a box, asked at a scan, refused in a file. An archived code, partner or thing finds nothing. A line keeps the thing that was picked when the partner is changed afterwards; it shows our own name, not the code. A learned code keeps the ID and the key it was offered with, so a second press adds nothing.
2. **One code, one thing.** Every way a row of codes is written goes through the five writers of the interpreter, and each asks after its write and inside its transaction: added, changed, linked, moved with values, brought back. Merging is refused while live codes name the one that goes. One key per type of codes, plain BEGIN, so the second sees the first. A file has at most 100 rows (300 with a key) and at most 15 seconds per 100 rows (a hundred took about four), so 20,000 codes are many short files and not one long hold. Somebody who adds one code meanwhile waits those seconds; a second file waits one second and is then ended, with nothing written. Two people cannot hang: a circle of waits is ended by the database, and one is refused.
3. **Rights.** Codes are read through the type's own list as the person, and both ends are opened again. The refusal says "in use" and names the thing only to who may open it. A shared partner's codes in another company are neither found nor refused. A paper says what stays empty before it is made.
4. **Papers.** Must 2.
5. **Without the part.** The part, its reader and its data are written only where declared. Turned on and off again a design equals the one before (unit test). I compared the ten recorded pages: outside their scripts all ten are the same, sign for sign.
6. **Speed.** 20,000 codes were measured, 100,000 were not. The measured search is a whole code with no partner on the form. With a partner the box also asks what begins with the text, and opens up to 50 things one after the other, twice each. Measure that case once: a partner named, 50 different things, one or two letters typed.

## More examples by hand
- "C 1" and " c1" for two things of Cy: same key, refused. "0C1" and "C1-": other codes, taken.
- A file row "West, Bo, 4711" gives Bolt. "Roof, Ada, 4712" where a thing of ours has that name: refused with both told, until the column is said to be theirs or ours.
- A file row with no partner and "HX-9", which only Bo has: taken as Bo's Hinge. Ruling 1 allows it; "Their numbers" refuses it.
- Two people give "NEW 1" and "new1" to two things at once: the second waits, then is refused.

## Worth knowing, no must
- The first filter of the rule uses the search text, which does not join full-width letters with plain ones; the comparison after it does. "HX-9" and the same in full-width letters can so stand for two things.
- Rule zero holds: nothing is named by type or page, the tests use made-up types. The part is closed for the staff sign-in. No new right, no migration. The three controls fit their claims; none covers the two musts.
