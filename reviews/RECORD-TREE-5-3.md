Verdict: ACCEPT
e01c9e2b94d71c190092072dee5c110d22c2f16b

RECORD-TREE-5, third read: only the difference 0b047ded51..e01c9e2b94, the page of a record that all companies share. Read by git only, nothing was run.

## Musts

None.

## What I looked for

- **RULE ZERO:** holds. The page takes the companies from the shared company list and the figures from the catalogue. No type, field or tree is named.
- **Rights, companies apart:** each row is a call of its own to `figuresOfRecord` with one company, and all rights are asked again for that company (`restsAsker`, `mayFigure`). A right in one company is not carried to the next, and what is missing is "not shown" in that row alone. A right to the shared type in one company only still tells nothing.
- **Whose names are told:** the companies come from the company list read as this person. Nothing is named that this list would not tell.
- **Never a part as the whole, never added up:** nothing adds the rows. Each says "In ...", in all ways a part can be shown. Which figures come back does not go by the company, so the headings of the first row fit all.
- **A record of one company** does not get here: only a type whose read has no company reaches the page without one, so two companies' records under one ID cannot be mixed.
- **Connections:** the page gives its own back first and the companies are read one after another, so one page does not take the whole pool.

## Shoulds (none holds it up)

1. **All companies share one clock.** `end` (5 s) in `engine-figure-read.ts` is set before the read waits for its turn, and on a page the companies wait for each other. With much under the record the last ones say "Could not be read just now", and mostly the same ones each time. It is honest and it keeps the page short, but the record should say it, or the clock start when the turn comes.
2. **The new test asks only as Ana, who may do everything.** `shows` takes a person already: add one who is kept from a figure, and one who may open only one company. The rights are proven a level below (`page(...)` with Ben), not on this page, and no control stands for this difference.
3. **The page of one of our own companies** is of no company either. With a figure on it (such as "Waits for approval") it can now show a row "In Company B" on the page of Company A. `engineRows` in the same file takes the record itself as the company there; `figures` should do the same.
4. **"Choose a company to see these figures"** still stands where the person can open no company or the company list cannot be read. There is no place to choose; say that there is no company to show them for.
5. **More than ten:** the page says how many there are, but nothing leads to the others.
6. **A figure that is no longer in the design,** beside another part whose figure is: the rows have no column then, and the part would show only the lines "In Company A", "In Company B". Leave the rows out there.

## For the owner

Nothing new in the database: no migration, function, login, right or table. New to see: on the page of a record that all companies share, the figures stand once for each company the person may open, at most ten, never added up. A company that is not active has no row.

Not verified by me: that the suites pass, a page in a browser.
