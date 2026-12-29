YOUR ID: LINES-AT-ONCE-1
A RECORD WITH ITS LINES, MADE AT ONCE FROM GIVEN VALUES. DESIGN FIRST. Migration 0470 if any.

Read lane-briefs/BLOCKS-ROUND.md first; it holds for you whole.

WHY: four jobs need the same writer, and it is built ONCE: reading a 30-line paper from a file, records that come from an outside system, a basket of a web page, and the assistant (today it makes a header and lines step by step, so earlier steps stay when a later one fails: packages/operations-agent/src/tools.ts). A file import refuses lines today (docs/execution/packets/IMPORT-FILE-1.md).
STANDS TODAY: people save a document with its lines in one go in the editor (apps/web/src/document-editor.ts and the operation gateway). Look there first: widen that path, never a second one that checks less.
BUILD one entry that takes a record type, header values, any number of kinds of lines and a key:
- all or nothing, in one transaction; the same key twice makes one and gives back the first;
- one source gives one record: the caller may name the source (a file, an outside record, a basket); a second person pressing at the same moment meets a lock and is told which record there is;
- the values are DATA from outside: checked exactly as typed ones, fields the person may not write refused, worked-out fields never taken, nothing in a text is obeyed;
- links by ID, or by a name or code that finds exactly one record the person may see; else a named doubt, line by line, never a guess;
- prices, starting values and dates are asked anew, and what differs from the given value is shown before the press;
- a person of the company presses with their own rights; it makes a DRAFT; money, stock and sending keep their own presses;
- up to 500 lines, with time measured; refusals name line and column in the company's words.
A preview (what would be made, with doubts and differences) and the press are two steps with the same checks.
First user in this lane: the assistant's plan, so that "make this order with 30 lines" is one act. Reading files, outside systems and baskets come later and only call it.
DONE WHEN: 30 lines of two kinds on a made-up type are made once under two presses at once; line 17 wrong: nothing is made and line 17 is named; a second company finds nothing of it.

THE ORCHESTRATOR'S READ OF THE DESIGN at b890d7314: go on building. Four points to take into it:
- The same key or source with OTHER content: never silently given back as if it were done. Say "This was made already from other values: ..." and what differs, where the person may open it.
- The key belongs to the person and the company who asked; a key of somebody else tells nothing about their record. A source belongs to the company, whoever asks.
- The ID worked out from a source must not be one that a person can press an ordinary create for beforehand (a record placed there by hand would block or fake the import). Say how, and test it.
- The mark of the look covers the company rules and every value they read, so that a rule that changes between look and press is said, not found after the yes. 500 lines with a company rule on each: measure it.
Then CODE FINAL LINES-AT-ONCE-1; one independent read of the code follows.


## THE CODE READ, 29 December: REVISE at 20a91054b, five small cures (claude/review-LINES-AT-ONCE-1-code). The writer itself is sound.
B1. Every row counts as an act of the class: a record with 30 lines is bulk wherever 30 single acts would be, so "bulk: ask" asks. Test: the recommended setting, 30 lines, no differences: a person is asked.
B2. RULING: a host without the writer never tells the model about `lines`: the word, the example and the hint come from what the host composes. The signed-in host stays WITHOUT the writer in this packet; opening it there is the owner's yes, later. Put one paragraph "What would open" in the record. Test on both hosts.
B3. A date and time takes exactly what the type's own create and the file import take; anything else is a doubt with line and column. No text is cut. Use their function, not a copy. Look at every other value kind of the writer for the same fault.
B4. Every difference can be read before the yes: the card says "and 7 more" and shows them all when opened, and a difference in money or quantity is never among the ones left out. What the model gets may be shorter, but says how many it leaves out.
B5. What the design fills in by itself, links included, stands on the card as filled in, is in the look and in the mark. Test: the customer's usual salesperson changes between look and press: nothing is made and the new look comes back.
SMALL: "made already" names a link that differs. After a lost answer the assistant looks once more with the SAME key before it plans anew. At most one such run at a time for each host, others wait in words, so that a 500-line order never takes the connections of people who save.
JOIN, not now: test numbers 850 to 852 are taken in BATCH-286; the batch renumbers.
Then CODE FINAL AGAIN LINES-AT-ONCE-1; the same reader looks only at these.
