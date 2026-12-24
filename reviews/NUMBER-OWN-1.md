Verdict: ACCEPT
b736371773249a61602920e29567506889944754 (the design only; the rulings below are binding and stand above the text)
# NUMBER-OWN-1: design read (orchestrator, 24 December)
GO ON BUILDING. Points 1, 2, 3, 6, 7 and 8 stand. Read from the design only; the code was not run.

BINDING
D1. "In order" is NOT done inside somebody's next create. That makes one person's Save write to every old record, hold the lock for all of them, and turn other people's open pages stale, with no line in the history. Instead: after go-live the list offers a press, "Give numbers to the 214 records without one". It needs the right that may edit those records today and no other. It reads how many and the first and last number before the yes, works in bounded parts (200 at most in one transaction, oldest first by the day they were made, then by id), can be pressed again after a break without a gap or a second number, and writes the ordinary history line for each record. A record locked by its stage: say how many were left out, or show that a number is allowed there as at create; never bypass a lock silently. New records are numbered from the start all the same, also while old ones have none.
D2. If numbers for new records are already given when that press comes, old ones simply go on after the highest. Say so in the approver's text and beside the press: old records then carry higher numbers than some newer ones.
D3. Every way a record is made gets its number once: page, assistant, linked step, raised record, repeating draft, copy, and a repeated request. List the ways in the record, with a test each or one test over all of them.
D4. Import: the field has left the inputs, so old numbers can not be brought in after go-live. The change's text says: bring in old records first, then turn numbering on. A file that carries the column afterwards is told so in words, not ignored.
D5. The highest typed number decides the next one. If it is far off (J-20260001 beside J-0150, or more digits than the engine holds), the approver reads the next number before the yes and may set a start; a start below the highest is refused in words.
D6. The lock is held until the save is finished, so finding the highest must stay quick: show the plan and the time with 50,000 records of one company, and that company B's records are not read.
D7. A record typed by hand at the moment of the switch: a test that the old release can not commit the number the allocator has just given. If it can, say how it is caught.

YOUR DECISIONS
- No counter table: accepted. "Never reused" then holds as long as numbering stays on; the text for taking it off says it.
- No unique key added to an existing field: accepted with D7.
- No history line for numbering old records: NO, see D1.
- A named stage as a second slice: yes, after slice 1 is code final, and only if no way of reaching the stage skips it.
