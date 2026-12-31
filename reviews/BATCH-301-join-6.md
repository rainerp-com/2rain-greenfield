Verdict: ACCEPT
71b3eab907ac624f139eae9957ff8163547eee20

Read with git only: the difference from 6ef0dcfce8, which is `test/postgres/together-papers.test.ts` and one line of the record. No program, no migration, no right is touched. What the fifth read found sound stands.

## The must of the fifth read is cured
- **Dollars at home.** 55.55 USD at 1.35 is asked as 74.99 CAD on both accounts, and no dollar figure may stand on the page. The new check, "no digit before USD", lets the name "Bank in USD" through and still catches an amount in dollars.
- **The refusal stays asked, with its assertions as they were.** `withoutHomeCurrency` leaves the company as the migration leaves books that held several currencies; by 0449 such books are read in the currency of each entry, so the way to the refusal is the real one.
- **Seen green on this commit:** run 52937460333, seven of seven, both halves in it.
- The line of the record now says what this red was.

## Should, may come after the landing
- The test does not ask that the sheet comes to 0.00 with the dollars in it. The log of run 52936358233 shows "Must be 0.00 0.00 CAD 0.00 CAD 0.00 CAD", so it is right today; one assertion would keep it so.
- From the fifth read, still open: the refusal "does not touch the account of the line in its currency" (`row-hosts.ts`) is asked by no test.

## `source-rights-everywhere`: half seen, no fault shown
Run 52935442020 (on e9d69a4dc3; only this test and the record changed since) ended red after I first pushed this file, by the clock and not by a finding:
- **The books half is green, in 703 s.** It is the half that went over its 1,200 s in the full run (shard 699 of 52928456936). In batch 296 it took 401 s (52918197086). Why it is still 1.75 times that I have not measured: the machine, more sources and columns to walk, or slower reads.
- **The stock half was cut off after about 6 minutes, unfinished.** Running single files stops at 18 minutes for the whole file; this half alone took 414 s in batch 296, so the two did not fit. In the full run at 6e01a3eae1 it did not finish either, in 9.5 minutes, stopped by the 30 minutes of the job. So it has not been seen green on this code.
- The full run gives 1,200 s to each test and 30 minutes to the job. At 703 s and about 414 s it fits; if the stock half is as much slower as the books half, it is close to 24 minutes with the setting up.
- **Before the push:** see the stock half green. The sure way is to put the two tests, which share nothing, in two files: each then fits both limits, and no limit is raised. To push without it is a risk that whoever holds LANDING takes knowingly: one shard may turn the full run red.
