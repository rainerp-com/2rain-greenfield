Verdict: ACCEPT
50067b7a06987bda37c8fc60f53b50590302b985

Second code read of LINES-AT-ONCE-1: only the change from 20a91054bf to this commit. Read with git; no test was run by the reader, so "red without its cure" is judged from the code. Names and amounts are invented.

## The five points
1. **Many lines count as many: cured.** `session.ts` 2520 gives one class for the record and one for every row of every kind. By hand: record + 9 lines = 10, runs; record + 10 = 11, asks; 30 lines in two kinds = 31, asks. The test has 9, 10 and 30 lines and "bulk: run"; the control counts one row a kind and is red.
2. **The signed-in chat is no longer told of lines: cured, in words.** The tool text, its schema and the "at most 12 steps" hint depend on the host having the writer (`session.tools`, `loop.ts` 345). A host without it refuses `lines` in words. The record now says the signed-in host stays without it. The test on that host reads all that the model is sent; the old text would fail it.
3. **A zone is never cut off: cured.** Clock times go through the file import's own reading, whole or not at all. By hand: `2026-12-10T15:00:00Z`, `...-06:00` and a bare day are doubts; `09:00`, `09:00:00` and `09:00:30` stay what they are; a UTC moment without a zone is a doubt. The import's code was moved, not changed. The old cut would take the first example, so the test is red without it.
4. **No difference is unsaid: cured.** Every number that differs is on the card at once, other values fill up to 20, the rest open under "And N more", also in the terminal; the model hears how many it was not given. By hand: 27 colours and a price on line 28 give 20 shown, the price among them, and 8 more. The old code stops at 20 and fails the test with 25 prices.
5. **Links the design fills in: cured.** They are read back after the run, stand on the card by name, count as filled in, and are in the mark. Left out: "Keeper: Ana Invented". Given otherwise: both names. Changed between look and press: nothing is made, the new one is shown. A link the person may not see has words and no ID, and no difference is told from it; that it changed still stops the press. The control hides the link and is red.

## The small ones
- "Made already, from other values" compares links too, and says when there are more than 20.
- After a lost answer the same key is looked up once, and again before the next plan of that type; the same record keeps its key. Read by hand for "it stood", "not known yet" and "nothing stands": none makes it twice.
- One look or press at a time on a host; the next waits 9.5 s without a connection, then hears that nothing of it began. A failure or a wait given up blocks nobody after it. Once only across two servers still rests on the database lock, and is tested on two.

## Anything new?
Rights, companies, prices and hidden values: nothing found. Every name is read as the person, in the company of the request; the mark stays keyed by the host. No type, page or company is named in the code.

## A rule that reads a total of the record: is it asked again at the END?
**No.** Such a rule is asked at the create of the record, when it has no lines (count and sum 0). `requireCreatedTotalsValidation` (`module-runtime-interpreter.ts` 15305) asks again after the lines, but only for creates that insert their lines themselves (templates, raised records). This writer makes separate creates and never calls it.
- A plain "at least two lines" or "total at most 500" cannot be published today: the compiler wants one example that passes and one that fails, on a record without lines.
- What can be published, "lines at most Allowed lines": Allowed 2, three given. Passed at 0, never asked again, made with three. The card does show the count when the record has that total.
- "If Ready is ticked, at least two lines", with Ready and three lines given: refused, though three are there. Nothing wrong is stored.
- A rule on a STORED total (a formula field) is safe against too much: every line works it out again and asks its rules, and the line that passes the limit is refused.

**Does it harm anybody today? No, so it does not block.** The ordinary editor saves the record first and then line by line, and gives the same result in all these cases; so does the assistant step by step. No protection is lost. But one press that is "whole or not at all" ought to keep the platform's own rule that no such rule passes on a record's empty total.

**Smallest cure:** for a record that comes with lines, put off its rules that read totals at its create, and ask them once after the last line, before the mark is compared, with the function that is there already. Do it in the look and in the press; a refusal is a doubt on the record itself. Test: Allowed 2 with 2 and with 3 lines; Ready with 1 and with 3. Until then one line in the record under "Limits". It should be in before the signed-in host gets the writer.

## Small, for later; none blocks
1. `askedAnew` (`record-with-lines.ts` 1398) now leaves out given links and given texts together. Where a text starts from a link that itself starts by itself, ours is read through the wrong one. A customer's usual depot is North (note "Gate 4"); given are South (note "Gate 9") and the note "Gate 4". The depot is named as different, the note is not. Before this change it was. Amounts are not touched, the given values are what is stored, and the card still asks. Cure: ask the texts with the given links kept, and the links in a run of their own.
2. `sameValue` (305) compares two clock times without their zones. Where each record has its own zone, 15:00 in one and 15:00 in another count as the same, and the card shows no zone.
