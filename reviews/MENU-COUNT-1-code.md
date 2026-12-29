Verdict: REVISE
1635f4ffb19a3929597317bf64b883da1a9afe0e

Read with git only; nothing was run. One must, small. Rights and company separation hold.

**RULE ZERO: kept.** One change kind on any entry of the menu, any list or view; no list, type or page of ours is named.

## Must

**1. While anybody talks to the assistant, the last numbers of a longer menu go missing, for everybody.**
Every request that is not a GET counts as a press until its answer ends (`app-server.ts`, `pressBegins`; `menu-count.ts`, `pressing`). A question to the assistant is such a request and stays open for the whole answer (`/?assistant=ask`, streamed). Meanwhile EACH number, and the check before them, first waits 300 ms (`standBack`). A menu of 12 entries then waits up to 3.9 s of its 6 s for nothing. The ten measured numbers took 2.3 to 3.1 s, so the last ones of the menu, always the same, get no number. As only one menu is counted at a time, everybody else also waits about twice as long, and past 60 s gets none.
CHAT-BLOCK-1 makes this permanent: its page keeps a POST (`watch`) open as long as a conversation is watched, and each new one also empties what is kept for that person.
*Cure:* (a) stand back once for a menu, or at most 300 ms for a whole menu, not for each number; (b) a talk with the assistant, and any other answer that is streamed, takes the kept numbers away at its start and its end, but is not counted in `pressing`; (c) decide "nobody pressed it" where the route is known, not by a list of three words in the address, so that CHAT-BLOCK-1 can say it of `watch` and `history`.
*Test:* one POST held open, a menu of 12 entries: all 12 numbers come, within the time of a menu without it.

## Your questions
- **Can a number tell what this person may not see?** I found no way. Each number goes through the part of a first page (`shownPart`): the right to the list, own records, the company, no view that a hidden field narrows, and an engine's list asked by its own rights. A number that failed, was late or is not theirs is left out, and nothing says which. "12+" says only what the list itself says to that person.
- **The memory's key:** complete. Person, sign-in, company, design (hash and fence) and the state of the rights. A role, right, company or design that changed finds nothing, also within the 20 seconds.
- **Who empties it:** only the person's own press, in any window. What others do is seen after at most 20 seconds on the next page and a minute on an open one, plus the wait for a turn. The record says so.
- **Two sign-ins in one browser:** see should 1.
- **Does the clock keep a session alive?** No. Only a click, or a request marked by our script, counts as activity (`pilot-composition-root.ts`, `foreground`); this ask has neither mark. A test holds it.
- **Can one slow company starve all others?** Not another customer: a signed-in program serves one customer. Inside one customer yes: ten people with a slow menu (6 s each) fill the minute, and the others get no number. A save is not held up. See should 2.
- **Taken away:** a view, list or entry is refused, with "Take that number off first". Good.
- **Controls:** both bite, but both are about the memory only. That is enough here: the PostgreSQL file asks rights, own records, a hidden field and the other company by HTTP.

## Shoulds
1. **Two sign-ins, one browser.** Ana's page stays open; in another window Ben signs in. A minute later Ana's page shows Ben's numbers by itself, under her name. It opens nothing (a reload would show Ben's page), but it is a wrong number. The menu already carries `data-principal`: send it along, and answer with no numbers when it is not the person who asks.
2. **Whoever goes from page to page loses their place.** Each new page drops the waiting ask and joins the end of the line. With 20 people over a large list (34 s in your table) a person who opens a page every 20 seconds never sees a number. Keep one ask for each person and company, let it finish and be kept, and let the next page join it. Say in the limits that beyond some 20 such people at once some get no number at all.
3. `test/postgres/menu-count.test.ts` could hold must 1's case; no new control is needed.

## At the join
- **PAGES-1, entries:** the company's own pages stand in the menu but are no surfaces, so `menuEntries` does not offer them and `inMenu` does not know them. The brief says any entry that leads to a list, page or view. Add them in both places, and refuse taking such a page off while a number leans on it.
- **PAGES-1, presses:** a press answered in place on an own page, or inside its frame, sends none of the two events the menu listens to (`northstar-form-ready`, `files-turned`), so the number stays old for up to a minute. Send one from `own-page-client.ts` after such a press. The same for `northstar-assistant-did`.
- **PAGES-1, text:** `app-server.ts` and `surface-runtime.ts` conflict. Keep in `shellDocument` the one `menuTree` for the menu and for the question whether to ask.
- **BOOKS-PARTS-1:** it has reader number 293 too; one must move. And a list it retires in the release because it is not placed is still "there" in the design, so a number that leans on it is not refused and simply vanishes. `menuCountProblem` has to ask `unplacedThings` as well.
- **OUTSIDE-1:** its preview is a GET and touches nothing of this. Only the shared lists and `document-http.ts` around it meet.
