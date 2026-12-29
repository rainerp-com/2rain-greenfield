Verdict: ACCEPT
0aba926c521538eca87e0d41a2b5a1904da667e2

Second read, of the cure alone: `19913401e9..0aba926c52`, by reading; no test, control or measurement was run by the reader. The times below are the lane's.
The blocking point is cured. A look has a ceiling (one door with 500 files, one company with 500 copies), `keep` asks for one picture, the delete finds its rows by keys, one door in error is set aside, and the loop rests ten times as long as the database worked. What was asked for as (a) to (e) is there.

## The five questions
1. **What is handed in.** It only says where to look.
   - A door that is named is taken only if it is for everyone and open, or prepared within the hour; else the next such door is. Tenant, company, type and field come from that door, and each picture given is asked by the full condition of its view. So no picture that no page shows, and none of another company.
   - `keep` writes the company of the door and only the very original that the door shows now. Hidden between its question and its write, the copy is a row nobody can read, and the round takes it away.
   - `gone` works out itself what is wanted, over all doors of the company. One narrow case: a record shown again in the milliseconds between that question and the delete loses its copy. Nothing is lost for good: the copy is missing, not wrong, and the next round makes it again.
   - Two workers at once do some work twice. The second write of the same copy does nothing, and a clash of their deletes is told as an error and tried again in the next round.
2. **A door that always fails: acceptable, no cure needed.** "Nobody can read them" is true for every way there is:
   - a visitor's question asks door, record, view and the file that stands there now, and only then the copy; a failing door gives an error and no picture. A record that is archived and a file that is taken off are found so with their own commit;
   - staff read a copy in the preview only through a version of the file that is not taken off and that they may open; no login may read the table.
   - "For ever" is only while that door is open and in error. Closed or suspended it is no longer asked, and its copies go; one that was only prepared counts for an hour. The operator is told the door and the number.
   - The original of a file that is taken off is kept by the product in any case (`0370`), so the small copy keeps nothing that would else be erased. If files are ever really erased, the copy must go in the same commit: write that beside the table.
3. **The walk skips nothing for good.** Doors, files and copies are gone through in the order of a key, and after the last comes the first. A row added before the place is come to in the next round; one that is removed moves nothing, since the place is a key and not a number of rows. A record cut in two by the 500 is handled whole.
   A door that is taken off gives its turn to the next. More than ten missing pictures among 500 files are made over several rounds, chosen by chance, so none waits behind the same others for ever.
4. **Rights.** The index is on our own table and changes no answer. The three functions belong to the one clean-up login of the worker, the helpers to nobody; the grants are written out and the loop takes them from everybody first. The set of originals this login can read is the same as before, up to ten at a time instead of one. The exception for the delete became narrower. Nothing else is wider.
5. **Times.** Honest for the size and state that were measured, and the main point is stated: a picture that is taken off is out of reach at once. Two half sentences are missing, see A.

## Small, none of them blocks
- **A. Say when the times are longer.** They are for a worker with little to make. While many copies are made, one look can work ten seconds and more on pictures, so 100 looks take some 20 to 30 minutes instead of 8 to 9, more with hard pictures, and a new picture can wait for much of that first day. They also grow with the number of open doors and of copies in the whole installation, not of one company alone.
- **B. A look that breaks as a whole asks the same door again** (`outside-pictures.ts`, `turn` is set only after the answer). Errors inside SQL are set aside, but a time limit of the server is not caught there. No such limit is set for this login today; if one comes, one slow door would hold up all others. Go on to another door after such an end.
- **C. A door that fails at the same 500 files each time** stands there and does not come to its later files. The operator is told, so it is enough to know it.

## Checked in the evidence
- The text of every control of the outside packets stands exactly once in the file it names; 2,718 entries under `db/migrations` = 2,672 + 46.
- The seven new controls break what they claim: original, record, place, both ceilings, one door, the rest. The tests hand in wrong doors, fields and places, break a door as first, middle and last, and hold a table locked.
- The earlier small points are done: the hour after preparing, the comment on the first bytes, and that a page with a picture rests on the right to files.
- Still for the join: `0397` is also the number of the lines; the notes in `OUTSIDE-1-LINES-code.md` stand.
