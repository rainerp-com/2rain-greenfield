Verdict: ACCEPT
b40544ac13cd814b6e00d7ff1ba51c79a428253c (the design only; the rulings below are binding)
# LOOKUP-KEEP-1: design read (orchestrator, 24 December, at b40544ac1)
GO ON BUILDING. One engine with a second kind of source is right; points 1, 3, 4, 6, 7 and 8 stand as written. Read from the design only; the code was not run.

BINDING
D1. A start never writes into a value that may not change: a field locked by its stage, an agreed price or section, a figure held or taken by an agreed record, a line or record on a live invoice (`agreed-price-fence.ts` and the locks of batches 264 to 268). Such a save does what it does today and the field stays as it is, also when it is empty and also when the link changes. Test: an old record with an empty price, already agreed or billed, is saved for another reason: no amount moves. This needs a control.
D2. The link is cleared: treat it as a change. A value still equal to the looked-up one becomes the "otherwise" value, or empty when there is none, and the page says so. A typed one stays.
D3. The linked record is archived, or has the field empty: an empty source goes to "otherwise"; 0.00 is a price and is used; an archived record follows what a link to it may do today.
D4. Typing exactly the looked-up amount counts as looked up, so a change of the link replaces it. Say this in the field's help. "Typed over" appears only when the amount differs.
D5. The amount is read in the same transaction as the write, under the lock order the other look-ups use. Two saves at once, and a price changed between the page and the press: what is stored and what "comes from" says always agree. Test both.
D6. The two evidence fields are withheld by their own source, separately from the target. "Cost of Part 20.00 plus 60 %" is a cost in words: also in history, export, search, print, the assistant's reading and a refusal's sentence.
D7. Bands: "up to" is inclusive (50.00 gives 80.00, 50.01 gives 67.51 at 35 %: 67.5135 rounded once). A percentage below -100, and two rows with an empty "up to", are refused in words. A test for each side of the edge.

YOUR TWO QUESTIONS
- Emptying a field brings the looked-up value back, 0.00 stays: yes, except where D1 says no.
- A price worked out from a cost is hidden from people without the cost right: yes, that is the default you build. Whether an owner may let such people see the selling price (never the cost, the mark-up or the evidence) is a wider sight and the owner's question. Do not build it; write it at the top of the record as an open question, and keep D6 so that it can be added later without a change of the engine.
