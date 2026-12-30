Verdict: ACCEPT
fa38b65abe815de41f969b35434edf2c73e32092

Read: the difference from 27891ef349, only the three musts and what their cures touch. By reading alone: no test was run for this review. No migration changed. RULE ZERO: nothing in the difference knows a type, trade or page by name.

## The three musts
1. **Only a real change is a choice: cured.** Both reads (the last change of each record, and the walk back through very many) now ask whether the old and the new value differ, in the field or in the words beside it. The walk back asks it before it takes the newest change of a record, so an unchanged save hides nothing. "12.5" against a stored "12.50" is no change; days are kept as plain days on both sides; a new record has no old value and counts. Tested with all fields sent, after a correction, by the assistant, after "Forget", and with more than 2,000 the same. The control turns off exactly this comparison.
2. **What the assistant writes is nobody's choice: cured.** One rule by who signs and by the way in (`writerOf`), and the statement that reads old changes uses the same list of ways in. The three places that only propose or ask ahead write nothing and give no way in; the two that write pass the real one. A person's later save makes it "checked" and it counts; changed again by the assistant it counts no more. Tested for the words, the yes and the count.
3. **A forgotten choice is gone from the list: cured.** It leaves before the rows are counted and the page is cut. Company, own records and rights still stand in the statement that finds the rows, so nothing new is told to anybody. A row is taken out only when the function that proposes does not count it either. One that is too far back stays, says so, and "Forget" refuses it. The test compares the exact rows before, after, and when it is chosen again.

The main should is taken too: the form says what it had proposed. That can only make a value count for less ("checked" in place of "chosen"), it is accepted only for a new record and only for fields that remember, so it cannot be misused.

## Musts
None.

## Shoulds (none holds up the merge)
1. **A yes/no field still loses the correction in between.** The form sends what it had proposed as the text "true"; the saved value is a real yes. The two are never found equal, so the save falls back to what would be proposed by now, and after a correction it says "Chosen by a person" and becomes the newest. Cure: read the proposed value the way the field's own value is read before comparing; one test with a yes/no field. (Numbers, days, choices, texts and links compare rightly.)
2. **The list can be slow after a large start by the program.** Where the program made many records before the field remembered, each group of them is asked again. If those groups together hold more than 50,000 records, they are asked one after another, with no limit on the time of the whole. Cure: ask in portions, or say "narrow the list" when the time is up. Until then name it under Cost.
3. The document editor sends what it had proposed, but no test proves it; the record says so. One test when that file is next touched.

## For the owner's list
As the record now has it: one new table with the right to read and add; one more index row for each change; whoever sees all records of the type and may change the field forgets a choice for the whole company, and for a type every company shares, for all companies.
