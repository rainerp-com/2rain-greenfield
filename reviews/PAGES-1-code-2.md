Verdict: REVISE
0f71c9a62618766cd5be90c9fd473289b806a7f2

Read with git only: the change since b5ff9de8b9, whole. Nothing was run. SR = `apps/web/src/surface-runtime.ts`. Points 2 and 3 and the small ones are cured. Point 1 is cured except for one way in, through a second company. It needs one line and one test. A look at those two is enough afterwards, not a new round.

## Blocking
**1. The false line above a list still comes for a person with roles in two companies.** SR 19217 (`listAsSeen`), used by `listAtAsSeen` 19852.
- `listAsSeen` always asks what is hidden in the company of the page: `company ? [company] : []`. The list drawn below it asks by the list's own rule (`withoutWithheldFields`, `companiesOfPage` 12916): for a record type that all companies share it asks no company, and then a field that is hidden in any company of the person is hidden (`somewhereHeld`, `role-reads.ts`). The query door does the same. So the two differ for every shared type.
- Example. Customers are shared, and Helper does not see their field "Credit". Jon is Helper in North and Foreman in South. Mila sends him the page "Counter" of South, which is for Foremen, with Customers narrowed to Credit: On hold. Above the list stands "Credit: On hold. Show all"; below it stand all 200 customers, without that field. This is the harm of the first read, by another road.
- The same line keeps a view narrowed by that field. The words then name the view, while the list, which does not have it, falls back to its first view (`readDeclaredListState`).
- `listAsSeen` is older than this packet and my own proposed cure rested on it; I did not see this then. The words above the list are new here.
- Smallest cure: `listAsSeen` asks the companies the list itself asks, `query.legalEntityScope && company ? [company] : []`, as `launcherMetrics` already does (a list over a source keeps the company, as now). The drawing at SR 19401 has the same expression; use the same value there.
- Test: a shared type with a field hidden from Helper; a person who is Helper in one company and something else in the other (`alsoHolds`, as in `role-reads.test.ts`); the page in the other company with `is` and with `view`: no such words, nothing of it in the address, all rows.

## The three points of the first read
1. **Words, address, tile and bar links:** for one company cured. All rest on `seen.list`; a hidden field, filter or view narrows nothing and is not named; a list that is not theirs gives no state; a failed reading becomes a failed part. The test covers `is`, `view`, both, and a search that still counts. It would be red without the cure.
2. **A Find list that found one record:** cured. A piece never opens at once (SR 3442); the list's own page still does. The test asks near, exact, and exact again.
3. **A bar and its list:** cured. No link, but one line with the reason, for lines, other records, void papers, stored currencies and a list that cannot be kept to that field. A pressed bar takes `view=all` and replaces search and archived. A report's own questions cannot be answered on a page, so they cannot part the two. Unit test over all reasons, and one with PostgreSQL.

## The small ones
Done, each with a test that fails without it, by reading: a filter pressed during a press; an answer lost on the way; late readings after Back, "Go on anyway" and Close; `//` in a path; a step that asks once more. Ticks that stay after a press were left, with a fair reason.

## Did the cures bring anything new
- Own records only, once only, old pages: nothing found. Late readings only read; the new call into the frame is optional, so an old page goes on working.
- Small: `lists` still holds a list whose reading right is refused later, in `listPiece`. A bar's link can then carry that list's id, and "A bar does not filter the list on this page" can speak of a list the person does not see. No record or figure is told. Cure: take only lists that were drawn.
- Small: a confirm step answered in place, not by a new page, still drops what was typed without a question.
- Rule zero: holds. No page, type or trade is named in the code; the yard is in the tests alone.

## For OUTSIDE-1-DOOR
1. Take `words`, `records`, `page`, `pagePartKey` and `partsStandOnce` from `page-parts.ts`; stored bytes and signed digests stay the same, proven against bytes from before the move.
2. Take the form from `page-form.ts` with its own limits (32 pages, 16 parts, 8 texts, 4,000 characters); one control `texts`, that of PAGES-1 with `shown`.
3. Keep its own checks of which view is for whom, beside `pagesProblem`; `everyone` and `customer` stay two readers, and a button leads only to a page of its own side.
4. Its answers stay outside our frames (`frame-ancestors 'none'`): the new directive for frames is for staff pages alone.
5. Keep both sides in app-server, compiler, `apply.ts` and the lists; reader 300 stays above 294; derive pins, baseline and lists again.

## For CHAT-BLOCK-1
1. `known` goes into `page-parts.ts` for staff only, with its choices, its reader and the check of who may see the source; its edits in `first-page.ts` move there.
2. `own-page-client.ts` must leave a live part (`data-live-holder`) in place at every reading, also when the whole block of parts is exchanged; for a part that is new or gone, `place()` must be callable again and must end its old connection, timers and listeners. Test: unsent words and a running answer outlive a press on a list.
3. The side place takes over from the deleted panel: `[data-assistant-panel]` and `[data-assistant-close]` in `own-page-client.ts` become its own marks, and it sends `northstar-assistant-open` so that the two take turns.
4. `screenNow()` reads only `surface` and `record` of the address, so on an own page it says nothing: it must read `data-assistant-page` (page, company, record beside).
5. What a talk changed must send `northstar-assistant-did`, so the page is read again; its script and hash must stand on own pages, and not in a framed record unless that is decided.

## Not read
The full run, the counts in the record, other browser specs, and the two other packets beyond what the join needs.
