Verdict: REVISE
efa0ccd73f67fbf15b4234d5937598537a31a11e

Read with git only, as the difference from c6267798e0: both records, 0412, 0413, the questions, the proof, the two lists, the button and their tests. Nothing was run; the counts are the lane's. The questions about the books and the writing of the proof are right. Two things in how the proof is looked up and told are not.

**RULE ZERO:** holds. Two sources and one entry of the step catalogue, placed and worded in Customize; no type, trade or page is named.

## Musts
1. **An act that is not among the newest is told as "Nothing was changed", and cannot be taken back.** The list goes by a period, so it shows old acts. But what stands beside each row comes from a second read of only the newest 2,000 rows of the whole company (`actsShown`, `agent-trail-read.ts`), and a row that is not among them falls to the words "Nothing was changed". That is false for a real act, also one that moved money. The button looks among the newest 5,000 (`actAt`, `agent-trail-action.ts`), so an older act "is not here", and each of its four questions reads up to 5,000 rows to find one. A company whose AI does 100 acts a day is there in three weeks.
   *Cure:* `agent_trail_rows` takes the IDs of the proofs asked for (the rows of the page; the one of the button), with the same rights as now. "Nothing was changed" is said only of a row that is an answer; an act that is not found says so. The changed form of the function goes into the owner's list.
   *Test:* one act, then more newer rows than the limit (the limit may be small in the test): the old act still says how it is taken back, and is taken back.
2. **An old figure is told by a right to the report, not to all that it was worked out from.** `seesWhole` (`sources-answer.ts`) says "whole" of a report over the fields of a list as soon as the person may open that report. Two ways round follow:
   - The report may be opened by somebody who may not read a linked record it groups by (customers, say): `authorizeReportBody` lets them in and marks that link hidden, and their own page shows "not shown" in place of the name. The proof shows them the names as whoever asked saw them, each with its amounts. The same answer lets such a name and figure pass in a question to a colleague.
   - The proof keeps only the report's ID. A later revision keeps that ID and may read another source. Whoever may read the new one is then told the old figures of the old one.

   *Cure:* a report with a hidden link is not whole. The proof keeps what the answer was worked out from (the source or list, its columns and links, or a digest of the report's body); where that is not what the report is today, only whoever asked is told, all others read "Not shown to you".
   *Tests,* on made-up types: a report by a linked record, a second person without the right to that type; a report that is given another source after the answer. Today only an engine's source is tested, no report over a list.

## Shoulds
- **"Now" is found by the name of the row** (`readsShown`). Two customers of one name: the second gets the first one's figure and a difference that is not there. Keep the row's ID with the answer; where a name stands twice and there is no ID, say "cannot be told apart".
- An answer without a source or records (a statement or an aggregate query) counts in "Read before it: n" but has no line under it. One line that says so.
- An answer from a source that judges its rows, or gives each person their own, reads "Not shown to you" also to the person who asked for it.
- The days of the list begin at midnight UTC, not the company's.
- More than 2,000 rows in the period gives "too many": say to choose a shorter one.

## The design's five musts
In code: M1 (proof first, under the key of the act, tied by the database in the act's own transaction; without one the act is refused, or a row says that nothing was written down), M2 (values as given, with the version), M4 (takes back by the ordinary step, with the rights of whoever presses, refused when changed since, a second press refused), M5 (list complete, the person's sentence never kept, erasing a chat empties the answers). M3 holds but for must 2. The seven controls of the proof and those of the questions name the reason they turn red for.

## At the join
- An act that leaves no receipt of the gateway gets no tie, so it stands in no list. `send` of AI-SEND-1 is the first. Its engine has to write the proof and tie it, or the record says that messages are not in "What the assistant did".
- 0412 writes `ledger_source_lines` whole. Compared with 0387: only `marks` is added, and nobody on main b4d5630f7b changed it. 0412 and 0413 are provisional numbers.
- "Turn back" of a journal with the mark of a job or shop fails in the base (named in the record).

## The owner's list
Held against the migrations and complete:
- three tables that keep what the AI read and did, closed to every login;
- three functions of the pages: write a proof, list the acts, read what an act rests on;
- guards that act by themselves: a proof cannot be changed or removed, never carries a robot as the person, each act is tied to its proof, and an erased chat loses its answers;
- `ledger_source_lines` also gives the marks of a line, for the reading login alone, and "hidden" for a type that the person may not read.

No new login, role or right. Must 1 changes one of these functions. The second read needs only the cures.
