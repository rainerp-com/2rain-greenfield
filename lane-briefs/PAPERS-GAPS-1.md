YOUR ID: PAPERS-GAPS-1
A COMPANY'S OWN PAPERS: AN EMPTY FIELD, AN ADDRESS, A CODE. Small. No migration.
Read lane-briefs/BLOCKS-ROUND.md first; it holds for you whole. BASE: packet/<YOUR ID> from origin/packet/BATCH-286, then merge origin/packet/PROVE-1 (tests only): its record docs/execution/packets/PROVE-1.md says what is missing, and its tests ASSERT the gap. When you cure a gap, turn that test round so that it proves the thing; never delete one.

FOUND by the proof (item 3, fault 3): an ordinary optional field that is empty stops the whole paper; a paper with an address field cannot be made (`formatField`, `document-template-sources.ts`); lines print in line order only.
FIRST look at what SCAN-1 brought (it is in your base: label sizes in `label-paper.ts`, codes of records): prove with one test that a label of a company's own type prints its code in a label size; build only what then still misses.
BUILD: an empty optional field prints as nothing, its label goes too where the company chose "leave out when empty"; a field the company marked as needed on the paper still stops it, by name, before the yes. An address prints as its text in the order of the country, on several lines. The lines of a paper may be sorted by any field of the line or of what it links to (a shelf), said in the template. A pick list, a packing paper and a paper for the carrier are templates and never new kinds in code; if the name of the paper cannot be the company's own today, make it so.
Papers that were made stay byte for byte as they are.
DONE WHEN the four papers of the proof are made from own templates on a made-up shipment, by clicks, with an empty phone number, an address and lines sorted by shelf.
I read this one myself. Push CODE FINAL PAPERS-GAPS-1.


ADDED 29 December, 07:20Z, from the proof at 0acb1b16d (packet/PROVE-1, merge that head): its fault 0. A paper's own lines print in NO fixed order: the paper asks them with `sort: []` (`document-template-sources.ts`), two runs gave two orders. Cure: without a sort chosen in the template the lines come in the order of the record itself (the line number a person sees on screen), and after a chosen sort the line number settles ties. For every paper of every type, also ones of today; papers already made stay as they are. A test with twelve lines written in another order than their number, red on the old code. The word "lines sorted by shelf" of the proof now needs no fault around it. Take packet/BATCH-286 at 540246786 with it.


## THE CODE IS READ (orchestrator), 29 December 09:59Z: ACCEPT at 09be16a0c7. ONE THING MORE, small and real, then you are done
Your record files it: a choice field prints its option ID, not its word. That is what a customer would read on a paper, so it is cured now, on this branch.
1. Every place where a paper prints a field prints the WORD of a choice, as the record's page says it today (the company's own label, renamed or not): a header field, a column of the lines, a field of a linked record (first and second link), a table of records that link here and the lines under one, under the tables, a label. The same for a yes/no field ("Yes"/"No" in the words of the page). An option that the design no longer has prints what the record's page shows for it, never an ID. Find first how the page does it and use that one function; no second list of words.
2. Look for the same fault beside it: the text of an email with a paper, the name of the file, the customer's own page of a paper, a printed list. Cure it where it is the same function; name the rest.
3. Papers made already are stored bytes and stay. Sorting by the company's order of the choices stays.
4. A test on a made-up type for each place in 1, red without the cure; run `prove-1-four-papers`, `paper-names`, `linked-paper`, `label-paper-clicks`, `document-templates`, `customer-statements` again, no more. Types, eslint, prettier, regen --check.
Push CODE FINAL AGAIN PAPERS-GAPS-1 with one line in the record in place of the filed one.
