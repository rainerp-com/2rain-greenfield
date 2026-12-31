by READ-TIME-PRICE-1-2, 2026-12-31T11:09Z

Left from the accepted read of TIME-PRICE-1 (reviews/TIME-PRICE-1-2.md on claude/review-TIME-PRICE-1-2), small; to be done before anybody asks to open what ends an amount that repeats (serviceEnds).
`drafts` in packages/postgres-provider/src/unbilled-lines-read.ts takes any header_fence as "held to the stages that are not called off". A charge whose amount ends by a return has such a fence now ($ends:...), and Issue does not ask its stage. So before a record is called off, the page says of a draft with only such charges "Issue it first: after this it can never be issued", which is not so.
Cure: `row.header_fence?.some(({ key }) => !isEndCell(key))` in place of `row.header_fence?.length`, one case in test/postgres/time-price-lost.test.ts, and a control.
