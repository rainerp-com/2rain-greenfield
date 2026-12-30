Verdict: ACCEPT
1f3ca4191d1a8e1fdd7230cd019293fabe7731b9

Read with git only, from main b4d5630f7b: migration 0408 whole and beside 0406, the model, Customize, the page, the tests and the controls. Nothing was run by me; what ran is the lane's own word. No must.

**Rule zero:** kept. No type, trade or page is named in code; the proof is on Kiln loads, Glaze batches and Clay mixes, made up in the test.

## The four musts of the design read
- **M1, equal rates on any day: cured.** `labour_rate_tied` compares with every rate for something else that says as much, whatever its day. It lets the new one in only when a rate that says more has begun by the later of the two days, and a person's own rate does not count as that for two that are nobody's. A company's old pair goes on counting; the next raise asks for the closer rate. Two people at once: equal rates always name the same person or none, so the lock for each person is enough. The control removes the lock and both get in.
- **M2, one rate for job and goods: cured.** `labour_hours_rated` is the only place that asks, for the job's figure and for the books. Amount and currency are kept for each hour, while it waits or is in goods. The rates stand inside `entries`, which `cost_told` and both reviews leave out; a test looks for them.
- **M3, the sentence: cured.** "Next closest rate, or without one", for the approver and before a rollback. It names the fields, not the rates, though the ruling asked for the rates. That is right: who approves may have no right to see rates.
- **M4, who is told: cured.** List and refusal leave out a value one link away on the server. A field a rate names cannot be hidden from a role, and a type of which a role sees only its own records cannot be named, also one link away.

## My examples, against the code
- 105.00 on a job for two, one finished: 52.50 in goods. Large corrected to 45.00: the job says 1 h at 40.00 and half an hour at 25.00, 52.50; the next finish takes 52.50. Before: 57.50.
- 105.00 waits, Large goes to 45.00, one more Large hour: 80.00 + 25.00 + 45.00 = 150.00, the press books 45.00.
- Large 40.00 from 1 May, Grade A 25.00 from 1 June, a raise of Large to 41.00 from 1 July: refused until a rate names both.

## Shoulds
1. **A company with many rates of one kind.** With a rate for each of 20 sizes, one rate for "Firing" alone is refused 20 times, each time naming one other. Let the refusal say how many more there are.
2. A value of the record's own field that is no longer offered still leaves the server; only the page keeps it back. Such a field may be hidden from a role by then. Leave it out in `labour_rate_shown`, as for a linked one.

## At the join
- I compared `cost_now` and `labour_rate_apply` line by line with 0406: nothing of theirs is lost.
- Shard 859 is also taken by COST-LATER-1. Migration 0408 and reader 290 are provisional.
- Whoever restates `labour_rate_said`, `labour_rate_facts`, `labour_rate_apply`, `labour_rates_for_record`, `labour_cost_for_record`, `cost_hours_of`, `cost_now` or `cost_hours_keep` starts from 0408, not 0406.

## For the owner's list
No new login, right, role or table, and nothing opens in the real sign-in. One new column, `cost_hours.rates`: the rate each hour was booked at, shown to nobody. Three functions people can already reach change:
- adding a pay rate refuses more (an equal rate; something of a record you may not read);
- the list of pay rates tells less;
- a job's labour is the same figure, and says how many entries count at a person's own rate.
Seven inner helpers are new; nobody can call them directly. The record's list agrees with the migration.
