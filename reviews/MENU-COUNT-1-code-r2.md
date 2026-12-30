Verdict: ACCEPT
53dd055a76abad571a8e69c4c596cc9108c74110

Difference read, 1635f4ffb1..53dd055a76, against my must and shoulds. Read with git only; nothing was run. No must is left.

## My must: cured
- One menu stands back for presses 300 ms in all, no longer before each number.
- A streamed answer empties what is kept at its start and its end, and nothing waits for it.
- Whether somebody pressed is said by the route that answers (`presses` of the assistant's mount), not by words in the address. An action it does not know counts as a press, the safe side.
- The test is the one asked for: a menu of 12 entries beside a POST held open, and beside a talk that never ends; all 12 numbers come, in time.

## My shoulds
1. **Two sign-ins in one browser: done.** The page sends whose menu it is; for another person, or without that word, the answer has no number, neither kept nor counted. Tested by HTTP and in Chromium.
2. **Slow lists: done.** One number at a time for all. A menu that has counted for a second lets those go first that have not. Whoever goes from page to page joins what is being counted for them. The limit beyond some 20 slow people is said.
3. The case stands in the PostgreSQL file.

## What the rewrite could have broken, and did not
- **Joining is as narrow as what is kept:** same person, sign-in, company, design and state of the rights, and no press in between. The control for another company also turns the joining test red.
- **A press:** what was counted beside it is not kept and not joined; it stops once no page waits for it.
- **A save is not slowed:** still one number at a time. The record says openly that this was not measured again.
- **A fault, a page that is gone, or a late menu** gives its place free; nobody is held up.
- **The sign-in still ends when it is due:** the new header is no mark of activity.
- **At the join:** the traps with PAGES-1, BOOKS-PARTS-1 and CHAT-BLOCK-1 stand on top of the record.

## Shoulds
None.

## For the owner's list
No new right, login, function, table or migration.
