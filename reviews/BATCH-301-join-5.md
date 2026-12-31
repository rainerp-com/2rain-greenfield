Verdict: REVISE
6ef0dcfce8015ba35675415d8b172761c6eeb461

Read with git only: the difference from 6e01a3eae1, the logs of the full run 52928456936 and the runs of single files named in the handoff. The program is sound. One changed test is red, and stays red.

## Must
**`test/postgres/together-papers.test.ts` is red on this code, and the record counts it as cured.** Run 52934868872 at ccdcbb0f0b: "two currencies are refused before any figure" does not find its refusal. The file and what it asks have not changed since; the only later change under it is `jit`, which is speed. The full run would be red again (shard 898).
- The program is right, the test is old. Since CURRENCY-1 a company with a home currency is told at home: the page shows "1020 Bank in USD, 74.99 CAD" (55.55 at 1.35) and the sheet comes to 0.00. CURRENCY-1.md says so: the refusal falls for companies with one home currency. It stays for books that hold several and have no home currency, and where two companies differ in theirs.
- Cure, in the test alone:
  1. After the entry in dollars, ask what is true now: 74.99 CAD stands in the sheet, "Must be 0.00" is 0.00, and nothing is refused.
  2. Then `withoutHomeCurrency(w.pool, w.rental)` (test/helpers/other-currency.ts) and ask the refusal with the assertions as they stand: "Default legal entity in CAD; Quayside Rentals in CAD and USD", no rows, no figure. By the code of `ledger_companies_together` this is the way to it that is left; I have not run it.
  Do not take the refusal out: this is the only PostgreSQL test I found of its words.
- Run the file alone, green, before the push. The line of the record on the first full run then says what this one was.

## The questions of the handoff
1. **`#pressedNowhere`: sound.** Both refusals are thrown by the gateway alone. In `#invokeOne` they come from `assertConfirmationGrant`, which compares the token with the request and the release and reads no record; a run can mint no token. So a record of another company, an unknown one and one's own are answered alike. Where a role sees only its own records, somebody else's and an unknown one are both refused by the right before that. What comes later in a press comes after the right was asked in the record's company. Only a run comes through: `standingAuthorityOf` reads a mark that the server's own sign-in sets; a person, and an AI employee working for a person, have none. `standing-authority-run` and `prepared-bills-safety` are green, and so are the seven controls.
2. **`jit = off`: speed only.** The two bodies, their rights and their owner are as they were; the picture of the database differs in these two settings and one stray space of 0451. The new check looks at every function with `enable_nestloop=off`; those two were the only ones without it. `together-goods` is green again (52935442020).
3. **The other changed tests ask no less.**
   - `payables`: a foreign and an unknown bill still give the same words, now by the right.
   - `receiving-authorization`: asks more, both the foreign and the own record.
   - `composed-application-suite`: still nothing moved, one line of evidence, no ID in it.
   - `stock-accounting-rails`: the denial of a press; the review stays "Unavailable" for both.
   - `screens-keep-back`: the right to save is given only after the part that keeps names back.
   - `customization`: still a refusal of the whole package, with the right as its subject and no patch blamed.
   - `NO_OTHER_CURRENCIES`: takes off one part those tests are not about.
   - `role-choices-journey`: the sentence it looks for stands under the boxes whenever they are open.
   - `tax-boxes`, `tax-boxes-size`, `odd-entries-exam`, `price-difference-account`, the three new columns and the tests that set dollars up first: right.
4. Every other red of the full run has its cure here, or was the refused download (shard 850). By script: all 129 controls that quote a changed file find their text exactly once. No stray spaces are left. RULE ZERO: nothing new is named.

## Should, may come after the landing
`row-make-edges`: the refusal "What is made does not touch the account of the line in its currency" (`row-hosts.ts`, `tie`) is asked by no test any more, for the books refuse that entry earlier. It guards money: a case whose entry is booked and misses the line's account would keep it proved.

## Not seen by me
`source-rights-everywhere` (52935442020) was still running when I wrote this. It has to be green, inside its 20 minutes, before the push.
