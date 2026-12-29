Verdict: ACCEPT
aa75ca19f8bb4881ec7bb69a406d6d3dcd862abf

Read: the difference 6df313f845..aa75ca19f8 alone, with git only; nothing was run. No file changed
between the last read (a1e247e3d1) and its start. M1 is cured, and nothing new was found.

1. **Another engine's parts are left alone: yes.** The panel's script takes only what stands in no
   other part (`owns` in `live-parts-client.ts`), so it does not matter whether the other part is
   above, below or nested. Every lookup of a list, box, log, number or task goes through it, also the
   list a talk brings along. A part that arrives later carries the same mark and is passed over too.
   On a page, each part still finds its own.
2. **Chats, Other chats, Tasks, the box and the number: right.** They are found in the panel's own bar
   and body. A kind the panel does not have itself is no longer borrowed from a neighbour, so the AI's
   tasks are not asked for because somebody's errands stand below.
3. **Styles: the panel's own body alone.** The rules that open a list, those for a wide panel and those
   for one talk alone name `.side-body` now. Which rule wins over which is as before.
4. **Words not sent stay with their company.** The part carries the company the page was drawn for, and
   the draft is kept under it. Until a page has named a company, they are kept without one, as before.
5. **Nothing arranged: as before.** What is drawn does not change: the new mark is only on another
   engine's part in an arranged panel, and none stands in the panel as it comes.
6. **The browser test goes red without the cure, by reading.** Without the script's part, the line for
   the logbook goes to the AI and the logbook stays empty. Without the styles, the pumps leave their
   place when "Other chats" opens. Without the company, the half line stands in the second company.
   The test has pumps and a logbook above, errands below, a chat that waits for a yes, and 390 px.
   The record says that it was seen red, first for the logbook and then for "Other chats".

**Not read:** anything outside this difference. **Not run**, as the record says too: the whole unit,
architecture and PostgreSQL suites and the full CI. The green results are the record's word.
