Verdict: ACCEPT
80ca2b6ce856afac488e8bf35df43392f4b0a052

Read with git only: the difference since 7f03a09d458674cadea969c90a12dde519dd8b30 and the record. Nothing was run. All names are invented.

## The two musts are whole
1. **A scan on a saved record.** The server now reads the record in the page's address, as the person, and adds the partners it names, unless the form names one of that type. On a saved crate for Bo, "4712", which only Ada has, takes nothing. "4711", which both have, takes Bo's Bolt without a question. This holds on the record's page, its form and in a pop-up over it. If nobody is named, the note says "Found as 4712 at Ada."
2. **An issued bill made again.** Every row at the thing is read, archived ones too, and those that left it since are found in the change documents. Each is judged by its links, its archive mark and its text on the day of the Issue.
   - 4711 archived and 4712 added since: still 4711. B-1 moved from Bolt to Nut since: still beside Bolt, not beside Nut. A code archived before the Issue and brought back since: not printed. The bill's own partner changed since: the partner of that day.
   - Where a row has no first entry in its history, the paper says so before it is made and prints none.

## What was asked
- **Not for this person, another partner, another company.** Rows, partner and thing are read through their own lists, as the person and in one company; if one of the three is missing, nothing is told. Rows found through the history are read again in the same way. The partner of the day of the Issue must be visible too, else the place counts as not seen.
- **Two partners with one code.** The one that is named decides. With none named both are shown, each with whose it is.
- **Taken for another code.** Blanks, capitals and full-width letters make no other code: "Ｃ１" for a second thing is refused beside "C 1", in either order. Leading noughts and dashes do: "0C1" is another code. A code stored in full-width letters is found only when typed so; that gives no answer, never a wrong one, and the record says it.
- **Do the tests fail for the right reason.** Yes, by reading: without the saved partner the scan on Bo's crate takes Ada's Bolt; without the day of the Issue the bill says 4712, and B-1 beside Nut. The moved links are written straight into the test database with their history entry; the test says so, and the entry has the form the program writes.
- **Anything new opened.** No right, no migration, no new package. The ten recorded pages differ from the batch before only in their scripts (compared).

## Worth knowing, no must
- With 100,000 codes the heaviest box took 301 to 325 ms, a little over the 300 asked for; the record says so. It was 1,245 ms.
