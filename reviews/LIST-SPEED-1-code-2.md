Verdict: ACCEPT
607ee39dba5b214d2d50151ff657472b0d34b181

The change since 3acc5e4dd alone, read from the source; nothing was run. Times are the record's, or marked as my estimate.

## Blocking
None. The blocking point of the first read is cured.

## Say openly
**"FOUND TOO, by PAGES-1" is not in this change, and the record does not say so.** Nothing under `apps/` changed; `resolveWorkspaceEntry` still reads every record through `workspaceList` (`workspace-entry.ts:213`). The proof is as strict as before, and opening a list costs as much as before: the 2.2 s the order speaks of are still there, so the record's page times are the list's own read, not the whole page. PAGES-1 at c563d73d57 does not change that file either. It needs an owner and a line in the record.

## Small
1. **Parents of the lines, "looked up by hash" (`figureParentAmongSql`), only up to a size.** PostgreSQL hashes such a list only if it expects it to fit its memory for hashing (8 MB as delivered). By my reckoning that is about 150,000 parents that hold a kept stage. Above it, each line is compared with the parents one by one, and the view would run into its time limit. Example: 200,000 closed jobs of one line each, and a view that goes by a figure over closed jobs. With ten lines to a job (20,000 parents) it is fine. Such a view does not finish on main either, so it does not block. Cure: put the parents in a map ahead of the statement too, as the sums are.
2. **Memory of the maps.** For 200,000 lines I estimate some 20 MB for one map and about 100 MB for a moment while it is built, outside the memory PostgreSQL limits; well under a second. One map cannot pass 256 MB, about three million records or lines; then the view fails with an error, never with a wrong sum. Write the bound down.
3. **`byIdSql` looks by the ID alone.** The key of stock movements has the period before it, so in a list of movements with a figure each row of a page would search the company's whole index. No such list was found or looked for in depth; use the whole key where it has a period.
4. **"What to order" over 2,000 items** now reads all portions and then still refuses; before, it refused after the first page. About 2 s for 10,000 items. It goes with BUY-ENOUGH-1.

## Answers
**1. Search: the same rows as main.** The plain branch gives its answer back in the database's language, so the other branch does too; callers that ask for "C" outside still get it. Main's own answers to 25 searches (Cyrillic, Greek, Chinese, ß, İ; begins, exactly, nearly, holds) are pinned in the test, on a field outside the key and without a folded copy. The loss for texts that have a folded copy but no place in the key is main's own, and filed.

**2. `listPortions`: not reachable from outside.** It is read only from the third argument of the gateway, and `buying-needs.ts` is the only program that sets it. The places that hand arguments on pass server-made ones. A request that names it is refused; a page of 2,000 gives 100 rows; more than 100 named records are refused. An export goes by its own maximum as before. Rights, own records, withheld fields and filters go the same way as for a page: only the size differs.
- A list that changes between two portions: portions go by position, so a row could be missed, and the count of the last portion need not show it. Today it cannot mislead: over 2,000 items the page refuses, and up to 2,000 is one portion, one statement. This is better than main's pages of 100. **At the join with BUY-ENOUGH-1 the refusal goes and this becomes real:** read all portions in one snapshot, or compare the count of the first and the last portion and read again if they differ.

**3. The sums ahead of the statement: bound as before.** Each map asks for the trusted tenant and environment, the companies this person may read, and rows not archived, and row security stands on every table. Where the company was compared (still open, lines and what is done of them, parents) it is part of the key or of the pair looked up; where it was not, it still is not.
- Own records only: the maps add up the same lines as the look-up record by record did, and the list itself is narrowed as before, so nobody sees a record or a count that is not theirs. Withheld fields and figures are decided before, untouched.
- No key can be empty (null IDs are left out, the company is never null), a missing sum is 0, amounts stay exact numbers. A sum used by another sum stands before it.
- Fifty companies: the cause I feared was measured and is gone, since no join is left whose way depends on what PostgreSQL expects; the test counts compared pairs, with the same record IDs in other tenants.
- Ties: the record ID still decides; tested over all pages. Rows, count and figures are one statement and one snapshot. The sums under a list and the "other currency" count carry the same maps in front, so their values keep their places.

**4. A few records by index: yes.** Up to and with 500 named, or 500 that hold the one record (it looks at 501 at most, and only picks the way, never the rows). The per-record form is the one a page uses, with the same term and conditions. The test compares both ways for figures and for "still open".

**5.** Not in the change; see "Say openly".

**6. Lists without figures: only the search fold differs.** No map, no extra question, the same statement text. The new count of holders is asked only for a view by a figure or by what is open.

**Controls.** All 412 on the five changed program files still find their line exactly once. For the join, the notes of the first read stand (shard 850 is taken by batch 286).

## Not read
The other files of BUY-ENOUGH-1 and PAGES-1; no plan, time or test was repeated.
