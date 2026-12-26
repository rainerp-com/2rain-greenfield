# PRICE-DAYS-1: a share of a price counts started days, and a monthly price goes by the calendar

Status: BUILDING. Branch `packet/PRICE-DAYS-1` from `2d55460ef` (batch 274). Money: Critical by content. The owner decided both on 25 December 2026.

## Design note: where it is today
- **Shares** are worked out in `cover.ts`: `advance` measures how much of a block is used in milliseconds, `prorates` says whether a price is charged for that part (`partial`, `combination: prorate`, or `partialTime: prorateShortestTail`). 8 days 12 hours is 8.5/7: 425.00.
- **A month** is a pricing window counted from the agreed start (`pricingWindows`, `monthDay`): 11 June to 11 July. `quote.ts` rates each window; the bills are differences of one running total (`running-total.ts` says which days they are for).
- **Customize.** The price form writes a month price alone with no window and no share (a begun month is whole). No form offers a share; the assistant and a rate plan written out (`addRatePlanVersion`) can. The words are in `pricing-window-words.ts` (form, preview, approver, assistant), `rate-price-words.ts` (page and bill).
- **Stored rules** with a share: PROOF-1's two, RATE-CARD-1's and the billing tests'. Starter designs have none.

## Design note: the change
1. **`partialBy: 'startedDays'`** on a time price. The charged time is rounded up to whole days, counted from the first charged moment as a day price counts them (a day of 23 or 25 hours is one), before any price is chosen. So 8 days 12 hours costs what 9 days cost, under every way of adding prices up. Beside a price per hour the time stays in hours and only the share of a longer price is rounded up.
2. **`pricingWindow: 'calendarMonth'`**, for a month price alone. A started day belongs to the calendar month in which it begins; a month costs price x its started days / the days of that month. The days count from each unit's own first charged moment. The prices of a month are those of its first moment.
3. **Old rules.** Neither value present means the old way: the same plan bytes, digest, prices, amounts and replay. Only the change being saved is asked for the new values (as READ-RIGHT-1 does it), so a recorded change still compiles.
4. **Refused in words, never another amount:** the new share in months or weeks of their own (a late hand-over would count a day twice at each edge); a share of a day or an hour (a started one is whole); a calendar month beside a shorter price or with a least time.
5. **Several prices:** nothing changes. "Month" there is from the day it begins to the same date of the next month, as part of the cheapest combination counted from the hand-over.
6. **A new version** of a rule under its name does not touch what is billed: a record with an issued line of the other form is refused in the words of `otherFormLines`; the line keeps a mark for it.
7. One surface reader rung, provisional 240. No migration expected; no right, account or setting.
