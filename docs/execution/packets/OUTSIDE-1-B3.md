# OUTSIDE-1-B3 — "Try it" also prices what goes by the item or its group

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-B3` from `packet/OUTSIDE-1-B2` at `3e4796b1f8` (accepted). Design: `OUTSIDE-1-SITE.md`, section 16 (row B3); `OUTSIDE-1-PRICE.md`, sections 3 to 8 and row 4d.
**RULE ZERO.** Which blocks make this, and can a company build the same without us? B1's part "Try it" and B2's question, with one more box on a line. Yes, by hand and by talking. No page of ours, and no shipped code names a type.

## FOR THE OWNER
- **One new function in the database:** `platform.billing_quote_terms_of`. It reads the prices of things that stand on no record, for the program's own login (`north_star_runtime`) and after the same checks of the reader as the read beside it. It writes nothing. **No new table, login, role, right or setting.**
- **What a person can do with it, once it is opened:** where a price depends on what is taken or its kind, staff also choose that, and read what the time comes to for that very one: "CAD 160.00 before tax".
- **What stays closed:** all of it, by B1's word `asks` of "A page of your own", alone and in a set. Nothing opens for people outside.

## What carries it, and what is new
- **Migration 0463, `billing_quote_terms_of`:** the text of `billing_quote_terms_for` (0336), told the thing instead of finding it from a record. Each thing must be a record of the rule's type in this company, by the check a price is published under (`billing_selector_fits`); one that is not, and nothing is told. The group is found, never taken from the caller, by the reader the bill uses (`billing_link_at`).
- **`priced-things.ts`:** which boxes the rules of a type need, one for each link or booking they price by. The question and its reader both ask it, so no box is read as another.
- **`workedOut` takes a `thing`** (`billing-quote.ts`), for what nobody saved only. The evidence, the choice of the closest price and the calculation are the bill's own, untouched.
- **Reused:** the door of B1 reads the thing first, as this person and in this company; the page, the form and the words of B1 and B2.

## From the read of B2
1. Lines give way to other people's requests, in a row. **A pause in each line alone does not do it:** all wait for one read of prices and end together. 25 lines of five years: 2.1 s in all; others waited 2,078 ms, now at most 191 ms. The clock has its test.
2. A customer's number in capitals is refused at its box already ("Choose from the list"); a test holds it. No code.
3. Above the highest number an amount says "That is more than may be asked here at once."; the label says which half finds how many there are.
4. An unexpected failure is logged by its kind and code, without its message.

## From its own read (ACCEPT at `5379fa3569`), both shoulds cured
1. A box is called as the record calls that link or booked place; two that would still read alike each say which rule they are for. Tested with two things of one type on one record, each with its own rule, beside the draft of the bill.
2. The sentence about the group stands only where a rule has an item and a group.

## Decisions, one line each
- What a rule prices by must be said, also where the link may stay empty on a record.
- A group moved later, a price published later and a list given later may change the bill; the question says so.
- Two rules that price by one link or booking share one box; by two, there are two boxes.
- A type nobody can read gets no box, and its rule keeps B2's reason.

## Controls (`test/evidence/OUTSIDE-1-B3.expected-red.json`, 6)
`outside-b3-` `foreign-thing`, `other-customer`, `hidden-thing`, `group-left-out`, `group-of-today`, `lines-at-once`: each red for its own reason and back.
PRICE-KIND-1's `pk1-page-mixes-records` points at its line again, with the same change.

## Test it yourself (in the local demo; the real sign-in keeps it closed)
On a type whose price rule goes by the booked one and its kind: Customize, "A page of your own", "Question 1", "What the time comes to: …", activate. Ask for the same time for two things of different kinds. Then save one, bill it, and compare.

## Times, in the sandbox
25 lines with four different things, the most there can be: 186 to 282 ms (without things 75 ms).

## What ran on this tree
- **PostgreSQL, at most three at once, green:** the three new files (`try-it-price-things`, `-bills`, `-linked`: 8 random bills, 5 worked out by hand, one week by week), `try-it-price`, `try-it`, `-count`, `-clicks`, `charge-so-far`, `price-of-time`, `price-of-new-dates`, `price-kind`, `price-kind-work`, `application-grants`, `engine-grants-explicit`, `migrations`.
- **Unit and architecture:** `try-it-price`, `try-it`; both type projects, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`. `test/architecture` whole: green but for the six cases B2 names, which this sandbox cannot run (four "matrix ...", two about a lease).
- Not run: the full run is GitHub's.

## Limits, and for whoever opens or joins it
- A record with two rules that both price by something cannot issue its bill until TWO-PRICED-RULES-1 (accepted) is in; so that test goes by the draft of the bill.
- B1's conditions for C7 hold for the thing as for the customer: outside it must come from the shown view.
- **For the joiner:** migration 0421 (0463 since BATCH-303) takes the next free number; it stands on `billing_selector_fits`, `billing_link_at` (0290) and the checks of 0336. `billing-quote.ts`: `PricedRead` has `unsaved`, `workedOut` has `thing`; `beforeWork` may be waited for. Shards 879 to 881 are provisional. A test that asks on a test clock adds `billing_quote_terms_of` to the lists in `rate-hires.ts` and `proof-world.ts`.
