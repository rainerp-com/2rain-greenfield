Verdict: REVISE
8f7ef28ede710abcf16ab117614e89cafbce05b9
For the owner: a record is no longer archived while somebody is clocked in on it, and that works everywhere I pressed it. No work is lost and no name reaches who may not see it.
Two sentences are not right yet. If somebody left the company with their clock still running, you are told "Clock out there first", and when you press that you read "Only they can clock out of it". There is a way, and nobody says it.
And taking finished goods out of stock again says "somebody is still clocked in", also to a person who may see who it is. Both are changes of words; I tried both cures and they work.

## Musts (from cdc865f746; what I expected and my bar were pushed before the first press: first commit of this branch)
1. **Somebody who left, on a type without "Correct time": the refusal sends its reader the wrong way.** RAN. The reader gets "Ben Okafor is still clocked in on this record. Clock out there first, then archive it." Ana does: "That entry is someone else's. Only they can clock out of it." Ben has no sign-in any more. The record went before this change and now stays, with no word of a way. The way exists and works (RAN): add "Correct time" for the type in Customize, name a person, they end the clock, the archive goes. Where the type has it already the sentence does say so.
   Cure, `running-clocks.ts` `clockRunsSentence`: "That person clocks out first" for "Clock out there first"; and where `timeCorrected` is false: "If they no longer can, add "Correct time" for these records in Customize: whoever is named for it ends that clock." The sentence without a name needs the same end. Test: `WORDS-PLAIN/left.test.ts`, red today, green with the cure.
2. **The undo of a finish says "somebody" to who may see who it is.** RAN. By the desk's word of 00:14Z this is a must; the harm itself is small, so the desk may judge it otherwise. The same person, the same record: archived directly "Ana Ruiz is still clocked in …"; by the undo "Equipment "SN-R" was made of this piece, and somebody is still clocked in on it."
   Cure, `module-runtime-interpreter.ts` `#madePieces`: after the savepoint ask `clockedIn(client, view, piece.entityId, piece.recordId, company)` and say the names, else "somebody". Test: `WORDS-PLAIN/piece.test.ts`, red today, green with the cure.

## 1. The new refusal
- RAN (`WORDS-PLAIN/clocks.test.ts`, green): nothing written and the revision kept; the same press (same key) goes once the clock has ended. Three weeks forgotten: refused, named. Two people: both named. A clock on another type with the same id does not hold the record. In another own company: named to who works there, and who does not is refused before, without a name. An assistant's press for a person who may see: named.
- RAN: 200 records of a list, one clock: 199 went, one stays with its reason.
- RAN: two at once, 12 times and once held at the same point: never an archived record with a running clock; the later one is refused in words.
- RAN: an import taken back keeps the record, "Time was clocked on it", by its own older question.
- RAN (the lane's test): who may archive and not see time reads "Somebody is …". Both controls red for their reason, and restored. Lines: `line-host` green.
- READ: a workflow cannot archive by itself, it proposes and a person presses. A new version that takes a clock away waits for running ones (older rule). Lines taken out of a count and lines a bill lets go read "Somebody is clocked in on it. Clock out first." for everybody; I know of no design in which a person clocks in on those.
- NOT CHECKED: a clock on another customer in the same database by a press. READ: the question asks tenant and environment.

## 2. The words
- RAN, goods that wait: an arrival, one of two arrivals, two returns; the waiting paper is named only to who may open it, else "an earlier movement of these goods". Released as the sentence says, the goods go. Too many, before the arrival, too late a date, no right to costs: each its own true reason.
- RAN, the lane's files for time zone, bank, empty boxes, hand-over, linked papers, put back, bill first: all green (time-clock, time-rules, clock-corrections, booking-times, bill-first-today, stock-finish-refused, document-stock-part-return-books, return-credit-discount, sections-one-bill-rules, put-back-part, many-makers-linked, bank-reconciliation-product, line-host).
- READ, should: "came in without a known cost, or at costs in two currencies" is also said when the books hold fewer than the shelf. I found no press that gets there. NOT CHECKED: a press through a real outside program.

## 3. `carriedRefusal`
RAN with ten texts, among them a name, a table and an account: only a name of the program's shape is kept, beside the error; one that is not listed is never shown, and figures and names behind it never. READ: only `refusal-words.ts` reads it; the class of a fault, and so every retry, is decided as before.

## 4. The functions and the list
- RAN: every function of both databases compared: one new, owner only, no login may call it; FOUR changed (the record's text names them all, its count says three), each only by the named phrase, with the same owner, rights and settings.
- Should: the list of 411 can take a new code when an old one comes off in the same change: the number stays and the test is green (READ). Compare with the list on main.
- RULE ZERO: no page, block, type or trade is named. READ.
