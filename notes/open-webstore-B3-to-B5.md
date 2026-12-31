by M-2, 2026-12-31T03:46Z

Webstore and customer portal, rows B4 and B5 of `docs/design-notes/OUTSIDE-1-SITE.md` (section 16) and OUTSIDE-1-PRICE.md on origin/packet/OUTSIDE-1-SITE. B1 and B2 are accepted; B3 is built at 5379fa3569 on packet/OUTSIDE-1-B3 and being read. Closed.
B4 (goods, and time and goods with one total) starts from B3 once it is accepted. What the builder should know:
- Settle first: a question has ONE list of lines (`given.each` in engine-sources.ts) and the door adds the total of that one list (`totalOf` in engine-questions.ts). One total over time AND goods needs a general way for two questions of one part to be added; never a private wire between the two engines.
- A price of goods asks what a save asks: `findStartingPrice` (starting-prices.ts) and then `evaluateDerivedField` on the field the line type keeps, never quantity times price. Its rights are new code and stand in `rests`.
- Traps met in B3: a pause in each line does not let others in, all lines wake together from one read of prices (`turn` in time-price-question-read.ts); a link has its name on its pages, use `linkLabels`; in a test put the assignment of a price list back in time too, or the bill leaves it out and is right.
B5 after B4 and A5.
