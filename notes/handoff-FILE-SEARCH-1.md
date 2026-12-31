by DESK, 2026-12-31T03:46Z

You are a BUILDER. Start from c110f6b0bc20462f850a0bbe0a672a2dd5f699ba (packet/BATCH-296; it lands next) unless this note names another commit. Push to packet/<your ID>. Claim it first and name the files you will change.
For all four pieces the owner ordered on 31 December (FILE-ROOM-1, FILE-SEARCH-1, RECORD-TREE-1, OTHER-NAMES-1):
- RULE ZERO: one general block for every record type, also types a company makes up tomorrow. Machines, manuals and photos are only examples. Prove it on a made-up type the code never names.
- Look first for what is there and widen it; no second copy of anything. The facts under "Today" were read on main at 19cfb859f3 and not run: check them first.
- Built closed, one independent read, required checks. Rights and keeping companies apart count as critical. A migration number is provisional.
- Small choices: take your own advice and list them in the record for the owner. New software (a library too), an outside service or a monthly cost: `post owner <slug>` with ONE plain question and your advice, and build the rest meanwhile.
- They run beside the current work and push nothing aside. End of the record: what a person can do now, in plain words, with one example to try.

FILE-SEARCH-1: SEARCH INSIDE FILES.
Want: somebody asks "which manual mentions error code E47?" and gets the file, its record, the page and the words around it.
Today: nothing is built. A design stands in docs/design-notes/AI-EMPLOYEE.md, section 12.2.
Done when:
- It works for PDF, Word, Excel and text. Scans and photos are read too, and marked as less sure.
- Codes and part numbers are found exactly, not only ordinary words.
- It works from the normal search box, and the assistant answers with the file and page as its source.
- Files already stored are covered. Saving a file does not get slower.
- Nobody finds, counts or gets a hint of a file they may not open. When a file goes, its text goes.
Order: reading text out of files starts NOW, as a part of its own with tests on invented files (look first at packages/runtime/src/file-read.ts and what FILL-FROM-FILE-1 reads already). Storing the text waits for the design of FILE-ROOM-1 (its agreement on the board). The place in the search is made by OTHER-NAMES-1 (agreement search-places).
