Verdict: REVISE
20a91054bfa73d59eae94e4c17d67abb9021afb0

Read with git only, against base d13877511. Nothing was run. The writer itself is sound: rights, companies, once only and all or nothing hold in the code. Five faults block. Four are at its edges, in what the assistant is told, shows and asks; one is in how a time is read. All have small cures.

## Blocking

**B1. A setting of the owner that says "ask me for large changes" is passed by.** `packages/operations-agent/src/session.ts` 2456-2471, `risk.ts` 215-248.
A plan of more than 10 records counts as `bulk`. The new code adds one class for the record and one for each KIND of lines (`together.operations`), not one for each line.
Example: the Recommended setting of an AI employee is "add and change: run" and "bulk: ask" (migration 0156). An order with 30 lines gives [createUpdate, createUpdate]: two, so not bulk, and with no difference it is made without a yes. 500 lines the same. Before, a plan with 11 records asked.
Cure: count every row (the class of a kind's create, once for each of its rows). Test: 11 records with `bulk: ask` show a card; with `bulk: run` they do not.

**B2. Signed-in people get an assistant that is told to use something it has not got.** `packages/operations-agent/src/tools.ts` 23, `session.ts` 1030-1032, `apps/api/src/pilot-composition-root.ts` 307, `apps/api/src/staff-chat.ts` 35.
The words of the tool are the same on every host: "A new record with lines is ONE step, alone in its plan … with lines". The signed-in host hands its chat four gateways and not `recordWithLines`.
Example: Ana, signed in, asks for an order with three lines. The model does as told and gets "step 1 (…): only a create takes lines", about a create. The step-by-step way still works, but the words now tell the model not to use it. What works on the base mostly stops. The record says "where the assistant is on … now it can do it whole"; for the signed-in host that is not so.
Cure: hand `recordWithLines` to the signed-in chat too, with one test through that host. Or give the words about lines only where the host has the writer, and correct the record. Which of the two is a question of what opens: see "For the owner".

**B3. A time with a zone is cut and kept as another time.** `packages/postgres-provider/src/record-with-lines.ts` 1749-1756 (`civil: text.slice(0, 16)`).
For a date with a time that is kept as local time, everything after the minutes is dropped without a word. In the editor that is harmless, since a form control sends no zone. Here the values come from outside, and the assistant is told to write dates as "ISO-8601 UTC".
Example: company six hours behind UTC, delivery at 09:00. The model writes `2026-12-10T15:00:00Z`; kept is 15:00 local, six hours late. A text with `-06:00` or `+02:00` loses its offset the same way. No doubt, no difference is said. On the base the one-by-one create refuses such a text (`resolveDateTimePatch`), and the file import refuses it too (`parseCivil`). So it is not "checked as typed".
Cure: take only a text without zone (seconds none or zero); anything else is a doubt in words, or is turned into the company's time by the shared function. Test with `Z`, with an offset, and without.

**B4. From the 21st difference on, the person is told nothing, and not that there is more.** `session.ts` 1128 (`ready.differs.slice(0, 20).map(differenceWords)`).
Example: a paper with 30 lines, all at another price than the company's own. The card names lines 1 to 20. Line 27 is given at 1,000.00 where the setup says 10.00. The table shows 1,000.00 as the price and nothing says that it differs. The yes is given on a card that looks complete. Doubts, by contrast, do say "And 7 more".
Cure: name every difference on the card (the lines are all there anyway), or at least "And N more lines differ" with the difference marked in its row. Test with 25.

**B5. A link that the company's design fills in by itself is not on the card, not among the differences and not in the mark.** `record-with-lines.ts` 1064-1126 (`targets`, `cellsOf`), 1162-1212 (`differencesOf`), 1216-1279 (`askedAnew`), 1283-1325 (`seenOf`).
Since LINK-START-1 a link may start from a linked record (the salesperson of the customer). The create fills it in (`startFromPlaces`). The writer looks only at the links that were GIVEN and at `values`; a stored record's `values` hold no links (`selectSql`, `rawRecord`).
Example: customer Harbour Kites, usual salesperson Ana. An order without a salesperson is looked at: the card says nothing of one. Before the press the customer gets Ben. The press is not "changed", and the order is Ben's. Nobody read Ana or Ben. Second case: the paper names Ben, the design says Ana: no difference is told, though the record says "the given one stays, ours stands beside it. Left out, ours is taken".
The step-by-step way did not show it either. But this writer promises that exactly what was read is made, and the four later users build on that.
Cure: read the links of each made record (the get can already state them: `relationTargets`), show them by name as filled in, put them in the mark, and compare given with ours. Test: such a link left out, given otherwise, and changed between look and press.

## Small (do not block)
1. **Made already, other link:** `otherwiseThere` compares values, never links. The same source with another customer says "from other values" and does not name the customer. Do it with B5.
2. **A lost answer in the assistant:** after `busy` the plan ends as failed, and a new plan has a new key. If the first press had stood after all, a second record is made. The base has the same gap for one record; here the cure is cheap: look once more with the same key before saying failed.
3. A programmed line's limit is counted, and the 50 lines are fine; a program on the record itself is not counted. Harmless.
4. What a program READ is not noted, only what it wrote (`noteRuleReads(… added)`). Its inputs are fields of the record itself, so the mark still holds them; the sentence "every value a rule or program read" says a little more than the code does.
5. What a follower only says ("left as it is") is dropped. A follower that would CHANGE another record refuses the whole, in words: good.
6. `recordNamed` turns any failure of the first lookup, a slow database too, into "No … was found". It was so in the file import.
7. Two columns of one kind with the same label show the first value twice on the card.

## What I looked for and found, in order
1. **Rights and companies: good.** Before a name, value or record is spoken of, the right to add each kind is asked in the company meant (`kindsOf`). Every record then goes through its own create and its live checks. A field withheld from the person leaves the query itself, so a code in it finds nothing. Links by ID, name or code are read as the person, archived ones left out. A record of the source that they may not open is "a … you may not open", without a name or a difference. A difference in a withheld field is not told. A changed value under a rule is said without the value; that something changed is told, which is meant.
2. **Once only: good.** Key: person, company, type. Source: company, type. Both locks are taken in one order, and what is there is read again under them. The proof in the request's ID is a plain hash, not signed; that is enough, because the ID is given by the server alone (`nextRequestId`; no header is read). It needs no key, so it lives through a restart and on a second server. The mark of the look is keyed for each host: elsewhere the person reads again, nothing is made twice. A record placed by hand under the source's key is passed over. An archived source comes again, 200 times.
3. **All or nothing: good.** One transaction, no savepoints; a refused line throws out of it. A look ends in ROLLBACK, and the database does not let a rehearsal commit. Numbers are "highest plus one" under a lock and no sequence, so a look uses none. Events, receipts and history go back with it; workflows start only from what was committed.
4. **The mark:** holds release, company, given links, every readable stored value, differences and what rules read through links. Missing: B5. Left out on purpose: next number, the instant, who pressed.
5. **Checked as typed:** the moved text is the same, letter for letter, for the editor (decimals, defaults, own values, UTC) and for the file import (lookup by name; the new code fields are passed by the writer only). Decimals stay text; `12,5` is a doubt; worked-out figures are compared and never written. Fault: B3.
6. **The assistant:** one card, one yes, all lines in the table. Text from outside is only ever a value. A create that has a review, a confirmation or a template is refused. Differences do stop an AI employee's setting. Faults: B1, B2, B4.
7. **Rule zero: kept.** No type, page or company is named in the writer. The proof type exists in the test helper alone; types are made the way Customize makes them, one test through Customize itself.
8. **Limits:** see below.
9. **Tests:** every claim of the design's read has a test that would be red without it, and the seven controls each take away the thing they name. The two moved controls make the same claims at the new place. The grown list in `g16-linked-reads-s2` is held tighter, not looser (no `changes`, three questions). `ci.yml` and `run-matrix.sh` only place five new files; nothing was taken out. Missing: tests for B1 to B5.

## Worked by hand
- 20 kites, 1 to 20 pieces at 10.00: 210 pieces, 2,100.00; two presses: the second waits, finds the first, "there". Good.
- Price given 10, maker's own 11.50, amount given 99 on 3 pieces: price stays 10.00 and is told; amount is 30.00 and is told. Good.
- Same key with 4 pieces for 3 on line 3: "given 4, there 3.00", nothing made. Good.
- Line 17 "a few": doubt on line 17, nothing opened. Good.
- Somebody of another company asks with our source: another key, "ready", hears nothing of ours. Good.
- `2026-12-10T15:00:00Z` in a local time: B3. 30 lines under "bulk: ask": B1. 30 different prices: B4.

## For the owner
- **What opens by the merge.** In the demo host with the assistant on: one yes can now make a record with up to 500 lines; before, a plan had at most 12 steps and could stop halfway. No new right, kind of change, posting or sending. With B1 cured an AI employee does nothing it did not do before under the same setting.
- For signed-in people nothing opens as the code stands (B2). If the cure is to hand them the writer, it is the same act they can do now in steps, with a yes each time, but larger. Under "nothing new opens without my yes" it should be on the list for a yes. Until then the words must not promise it.
- **Others wait.** A look or a press of 500 lines holds the numbers of that type for about 11 seconds, and a look may be run twice. Whoever adds a record of that type meanwhile waits; nothing is lost. The bound of 60 seconds is safe for the data, since it rolls back. But the signed-in host has six connections: five people saving orders in those seconds would hold up everybody. Before a file or a web basket uses this there, large ones should go one at a time.

## For the join (BATCH-286 at c03926e39)
- Both sides changed eight files. Conflicts: `ci.yml`, `package.json`, `composed-application-runtime.ts` (keep both gateways), `run-matrix.sh`.
- **Test numbers 850, 851 and 852 are taken there by other files.** Give this lane's five new ones, in the headers of the files too, and make the shared lists again.
- `record-writer-transaction.ts`, `serving-gateways.ts`, `record-file-import.ts` and `document-editor.ts` join by themselves; run `file-import`, `opening-bills` and the editor's own tests after it.
- 286 brings another "which record does this text name" (`named-records.ts`, codes put on records). `record-by-name.ts` does not know those codes. No fault now; one answer for both is worth a task.
- After the join, run the five new files, `g16-linked-reads-s2`, the seven controls and the two moved ones.
