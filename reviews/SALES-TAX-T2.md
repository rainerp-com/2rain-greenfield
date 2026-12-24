Verdict: ACCEPT
43dfab6f8acc73730386d525010a4e05be476ada

## Round 2 (43dfab6f8, read against 73320aad8 only)
The part below this one is round 1, at 73320aad86fb579e3fa4c203ada7f30494ab4a0a. The branch has one later commit, a note for the lane; I stayed on 43dfab6f8. Nothing was run.

**The five points**
1. "Still missing" for each code: done (`tax-settings.ts` 209-322). Registered in Place 1 only, code X whole: nothing about Place 2 (test, and control `t2-missing-own-places`). One gap, note a.
2. The old list stays where the page is closed: done (`surface-runtime.ts`, `loadShellMenu`, `unusedList: gateways.taxSettings ? ...`). The staff server no longer asks for the list at all, so note 4 of round 1 is gone there. Control `t2-old-list-only-door` on a running staff server.
3. Tests: done. Cross-site posts, second press (one receipt), the page absent on a running staff server for the owner, the company's day on both sides of its midnight, 10.0, 0.1, 10,5, seven decimals.
4. The two controls: done, both claims now say what they prove. All 15 originals occur once.
5. Smaller notes: done for 5 to 9 of round 1, with two slips, notes b and c.

**New, none blocking**
a. A company that worked in Place 2 and whose number there has ENDED (or starts next month) is treated as one that never worked there: code Y drops out of "Still missing" once code X is whole. Round 1 said it. Issue still refuses loudly, so no wrong amount. Fix: `elsewhere` only when the company has no number at all for that place, ended and later ones counted. Test: Place 2's number ended yesterday, X whole: the page names Place 2.
b. The sentence for "claimed back" reads "from 0 to 100. with a point and 6 decimals at most." The full stop should be a comma.
c. That the day is the UTC one is said only when something is missing; an empty box does not say it.
d. A code that is "no tax" today and gets a tax from 1 July, with number and accounts there, reads as nothing missing. Round 1 said that rates start later. Harmless; no test holds either answer.
e. The record is behind the code: point 9 ("in the real sign-in too") and the line on `golden-renders.json` are no longer true (only the style sheet's name differs from T1 now), and it lists 13 controls, not 15.

**Older tests:** none made weaker. The sentences got "for tax code X:" in front; every count and refusal stayed.
**Rights and amounts:** nothing changed in who may read or write, in what is stored, or in what is sent to "Put account".
**Joining:** the code can be joined as it is once T1's round 2 is merged in, the tax tests and controls have run on that tree, and the record is true. Notes a and b are a line each and best done with that merge.

Read against d4d7ef6a0 (T1 as merged in): all product code of the diff, both test files, the 13 controls, the changed recorded pages, and the T1 functions the page rests on. Read only; nothing was run. The branch tip was still 73320aad8 when I finished. There is no record yet, so no claim of a record was judged.

## Blocking defects
None. I found no way for this diff to store a wrong rate or account in silence, to show or change another company's numbers or accounts, or to give a person more than T1 gave.

## What I checked, and the answer
- **Who sees it, who may write.** The menu entry shows for who holds "Put account" or the tax rights. The page then asks per company: numbers and accounts need the rights for that company; places, taxes, codes and rates need them for the whole group. The page only offers; the catalog, its SQL and "Put account" decide again on every read and every yes. Without the right, reading, a form, a review and a yes all give the same 403 page, and nothing is stored (tested, 6 calls).
- **One company.** The person for one company gets no rates, no codes and no history of them, and 403 for the other company and the four shared forms (tested). A forged `action`, review ID or number ID is stopped in SQL: the review belongs to the person, and the company comes from the stored number.
- **Cross-site, repeated.** A POST must be same-origin. A used review refuses. An account's yes has one key made from its grant, so a second press is the same change.
- **Before the yes.** Rate, share claimed back, first day, code, in use or not, whose companies it counts for, and every version that goes out of use with its rates, a planned later one too (clicked: 11 % before a planned 12 %). For an account: tax, side, old and new account.
- **Confirmed is what was read.** A code, name or number goes by the stored review and its digest; somebody else's change refuses. An account's grant holds the exact inputs, the company's revision and the account seen.
- **Percent.** 10, 10.0 and 0.1 are taken and shown back as 10 %, 10 %, 0.1 %. 10,5, a minus, above 100, and more than 6 decimals are refused in a sentence. No digit is rounded. A day in the past is allowed; the database refuses it when a live bill already used the code.
- **Installed owner without the rights yet.** Reads the way there with a link to Customize. It is true: the owner's seat is filled again when a next design is verified, and a role that gains a grant is a new version, so it must be given again.
- **Real sign-in.** Only `composition-root.ts` hands the page to the web server, and only for `LOCAL_DEMO`. The staff server (`pilot-composition-root.ts`) does not name it: no signed-in person can reach it today, not even the owner; `/?salesTax` there is the ordinary start page and no menu entry shows. That fits "closed until the owner says yes".
- **Recorded pages.** Compared by script: only the style sheet's name and the "Tax codes" entry changed, in 10 pages. No release file moved.
- **Markup.** Every typed or stored text is escaped. No real rate, place or "taxed or not" is in the program, its hints or its tests.

## Not blocking, the first three are worth doing before BUILT
1. **"Still missing" never becomes empty for a company that does not work in every place.** `stillMissing` goes through all active codes of the group. Example: code X is for Place 1, code Y for Place 2, and Tax Two is registered in Place 1 only, with its accounts. It can tax every bill with X, yet its page always says "this company's tax number for Place 2" and "an account for ...". The sentence above it ("cannot tax every bill") is true, but the brief says "then nothing", and it nudges a company to enter a number it does not have. Fix: say it per code ("Code X can be used. For code Y is missing: ..."). Test: two codes, two places, a number for one.
2. **The old list goes in the real sign-in too, where the new page is closed.** `unusedTaxCodes` does not look at `taxSettings`. A new signed-in company that wants a rate on the built-in invoices finds no door to enter its FIRST "Tax codes" record; before, it was in the menu. No record is lost, and the brief says exactly this, so it is not a defect of the lane. The orchestrator should know it; one line (hide it only where the new page is offered) would avoid it.
3. **Tests that are missing for claims that hold by reading:** a cross-site POST to this route; a second press of an account's yes; the two pages in the real sign-in (the test reads the source text only); "today" in the company's time zone; 10.0, 0.1 and too many decimals.
4. An empty old list is asked for again on every page of every person who may read it, also on the staff server, because only "has a record" is remembered. One small read a page; watch the speed gate.
5. If the company's day cannot be read, the page takes the UTC day without saying so (`renderTaxSettings`, `today`). For some hours "Still missing" can be a day early. `sendingToday` beside it tells the two apart.
6. When a person may not read the accounts (`accounts` null), "Still missing" is silent about them. Today both rights come together, so only hand-made grants reach it. One sentence would do.
7. An account for one currency that is switched off still "counts instead" on the page, and "Still missing" does not name it; Issue would refuse. No page can make such an account today.
8. The sentence for a rate with 7 decimals does not say that 6 is the most; the one for "claimed back" does not say to use a point.
9. "The account is already in the books" in the review is what the person said, not what was looked up; the yes checks it and refuses. "You said it is already in the books" would be true.
10. The menu entry can lead to 403 when the person's only company is not active, or the company list is closed to them.
11. "Who" reads "another person (ID ends ...)". Honest, but an owner cannot tell who it was.
12. Two people who enter the same new tax in two codes at once still make it twice; only T1 round 2's unique name closes that. Merge it before BUILT, as the notes say.

## Controls
All 13 originals occur once. Two prove less than they say:
- `t2-account-seen`: with the mutation the yes is still refused, because the grant no longer matches; only the sentence changes. Say so in the claim.
- `t2-rate-within-100` speaks of a comma too; its mutation touches only the limit of 100.

## Join notes
T1 round 2 (tax_granted, the ID spelling, one name for one tax). `ci.yml` and `package.json` shard 356, `reachability-producers.ts`, `repository-hygiene.test.ts`, the 10 recorded pages (style sheet name: any row that touches `ledger-styles.ts`), `shellDocument` and `renderSurfaceRuntime`. Any test that opens "Tax codes" from the menu of an empty company will not find it.

## Not verified
Nothing was run: no test, control, typecheck or browser. Whether the clicked journey and the phone sizes are green is the lane's to show. Full CI, the speed gate and the older browser tests with the shorter menu have not run on this branch.
