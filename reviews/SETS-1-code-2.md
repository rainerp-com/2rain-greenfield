Verdict: ACCEPT
959ae6d992f3416a9ca8fab2919597f7e3d4f0bf

Second code read of SETS-1: only the difference 2b3abcffbc..959ae6d992, against my REVISE. Read with git; no test was run by me. The numbers below are what the tests assert.

## The four questions
1. **Own goods or parts, never both, at every way in: yes while a design has sets; one gap once sets are taken off (S1).** Two halves close it. A line with live parts is no stock line of its own (`linePartsSql`). No parts are written while goods of the line are held, on a waiting slip or out (`ownGoods`), by a save, a set chosen later, a part added by hand or a part brought back. Typed, filled, button and assistant lines pass the same writer; import and self-acting workflows cannot bring such a line.
   - Sets first, stock on the priced lines later: 3 leave for 3, and Buying needs 3, not 6.
   - 5 carts kept in stock later: 15 wheels leave, no cart; also after the line is removed and brought back.
   - The way back with 3 of 5 out: no parts on top; after putting back and saving again, 15 wheels, once.
   - Two at once: the save and the Take both lock the record before they ask, so the second sees the first. By reading; there is no new test of this pair.
2. **One answer: yes.** Hold, Take, what is owed, the pick list, the page, Buying, the plan for made parts, supplier delivery and the bill by what was taken all ask it. The page asks through the person's own reads, with the same rule. One figure does not, see S3.
3. **A line that already breaks the rule: it opens, but one kind is not told what to do, see S1.** A line with parts and none of its own goods out is right at once. One with own goods out and no parts is told in words, by Take and by the hold.
4. **A design without sets: same bytes, same speed.** Nothing in the compiler or Customize changed. The question becomes the constant `false`; the figures get no extra condition. What is left is a short look through the design in memory.

## My small points
All cured: a set beside loose lines is told by the hold and by Take; too many list lines says "too many"; billing "by what was taken" is in Limits; cost and margin say "so far"; a part is named only to who may read it; an empty list is told; a kept item inside a list stays one part (tested). Two new controls, one for each half, are in the manifest; the record says they ran red.

## Small, none blocks
- **S1. Own goods out AND live parts on one line.** `lineStockPosition` counts a line as a stock line when it is stocked *or* something of it is out. So with 5 sold, 3 carts out and 15 wheels as live parts, the line still offers 2 more carts, a hold would keep them, and no note is given because the parts are right. While sets are on, no door I found makes such a line. With sets taken off, a part linked by hand does, and the Limits sentence ("the goods of that priced line then do not leave") is then not true. Nothing of this kind is stored in any company yet. Cure: a line with parts wants nothing more of its own; say "3 of it left from the line itself: put them back". One test, in the next change that touches this file.
- **S2. A person who may not read the parts table** sees the stock table of the priced lines as withheld wherever an item there is kept in stock, also on records without a set. Honest, but more is hidden than needed. Put it in Limits, or ask only whether parts exist.
- **S3. The first cost plan** (migration 0315) still counts a priced line by its item. If the priced lines keep a plan and the item is kept in stock later, the plan shows carts while wheels are what it costs. It is a comparison only; nothing is posted from it. One line in Limits.

No further read of this packet is needed for these three.
