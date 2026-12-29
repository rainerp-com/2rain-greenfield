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
