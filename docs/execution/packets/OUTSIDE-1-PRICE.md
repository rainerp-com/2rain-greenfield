# OUTSIDE-1-PRICE — What the agreed time of a record comes to, before it is handed over

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-PRICE`, slice 4a of `docs/design-notes/OUTSIDE-1-PRICE.md`, on `packet/OUTSIDE-1` 1c16d367c6 (main 002999c562).
Money, Critical, for staff only. No migration, right, grant, release byte or kind of change.

## What a person sees, and where
- **In a list** of one company: a column "Price of the time (before tax)", chosen in Customize. Below the amount: before tax, the moment of
  the prices, what is not in it; or "—" and the reason. That text now wraps, for every engine's note: on one line it hid the amount.
- **On a record page**, in any part: each line, the total, and every reason. Something that is not known is never 0.00.
- **RULE ZERO:** existing blocks make it (a list column, a part of a page); the tests use made-up types.

## Where the design was left; judged again and kept
- A unit with nothing booked is priced for one and says so (its rule bills one); a pool with nothing booked is refused.
- Lines count also where no bill drafts them. An agreed total refuses too, as Generate does. A stage counts where the bill asks one.
- Hidden kinds of lines without a price are told of in general, and the total stays; a hidden line WITH a price leaves no total.

## Changed by this lane
- **Speed.** 25 records took 7 to 10 s, one with 25 lines 3 to 4 s. All lines now ask together, 50 at a time, and one question replaces three:
  the history also tells what is booked; the booking engine is asked again only where more than one is. After 2 s the rest says so.
- Shared code: `billingPlannedPrice` takes a history already read (`neverOut`); no other caller gives it. No amount of an older test moved.
- The workflow reader, new from main, gives no revision: a figure that needs one is then unread. The type check found it.
- `RUNNING-CHARGE-2` `rc2-invoice-permission` quotes its line where it stands now; it ran red and back.
- Orders and hires of the new tests are installed, not saved; shards 850 to 853.

## Times (local, three other tests running beside it)
25 records with 2 lines each: 1.2 to 1.4 s, all priced; the list page 1.7 s. One record with 25 lines: 0.4 to 0.5 s; its page 0.9 s.

## Tests (PostgreSQL, passed / failed)
- Older, on 5a284c3d86: `billing-` advance-fee-retired 1/0, binding-button 5/0, -interval 4/0, -possession 16/0, drafts 8/0, exchange 1/0,
  fee-rolled-back 8/0, first-week-voided 1/0, hand-over-corrected 1/0, many-bindings 12/0, many-possession 1/0, plan-id-reused 3/0,
  price-kind-replaced 3/0, rate-card-fee-rolled-back 1/0, rhythm 9/0, -ahead 8/0, -units 4/0, start-moved 1/0, supply-posting 3/0,
  supply-tax 6/0, terms-compiler 14/0, -cycle-journeys 6/0, -quote-gateways 1/0. The change to `billing-quote.ts` came after these; only a planned price uses it.
- On a2b3a499ee: `charge-so-far` 9/0, -at-end 4/0, -periods 3/0, -possession 6/0.
- On c193f99ac8: `facts-of-dates` 4/0, `fee-with-time` 12/0, -prices 3/0, -units 5/0, -rhythms 5/0, `hire-corrections-dates` 1/0, `hire-dates` 6/0.
- On 7dc770d1d6: `plan-dates` 6/0, `lost-unit-dates` 8/0, `price-days` 7/0, `record-parts-rights` 5/0, -rows 4/0, `several-units-kind` 1/0, -joined 4/0.
- On ed92a9281a: `several-units` 26/0, -bills 17/0, -sixty 4/0, `billing-binding-rollback` 11/0 (a first run was killed for memory),
  `billing-weekly-fee-rolled-back` 1/0. On 2871cd2dbf: `engine-figures` 7/0, `price-days-before` 4/0.
- New: `price-of-time` 11/0 in 142 s (its files are those of 2871cd2dbf); on ed92a9281a -lines 12/0 in 100 s, -meter 4/0 in 122 s,
  -currencies 3/0 in 157 s. Asked is what is billed, to the cent: eight fixed cases, six of any dates, an order with two units and a fee.
- A role kept to its own records of an order or its units is refused in the setup, tried on the design itself (-lines).

## Controls (`test/evidence/OUTSIDE-1-PRICE.expected-red.json`), each red for its reason and back
Unknown part as 0 (six tests, all by a total); currency check of a part; of the total; `mayRead` always yes: nobody gets an amount, the
current policy refuses behind it: these on ed92a9281a. No meter found: on 021e675f4f, as the one of `RUNNING-CHARGE-2`.

## Gates
Types in both halves (on 2871cd2dbf); eslint, prettier, `regen-shared --check`, language coverage 6,367, 50 unit tests: clean.
Architecture on 2871cd2dbf: 250/0, 197/1, `dependency-boundaries` 23/3; these four need a real Docker, as in `OUTSIDE-1`.
**Two reds that are not of this packet and were left:** `check-expected-red.sh` on `SERVICE-DUE-1` `due-company-boundary`, held for a decision
in `OUTSIDE-1`; and the unit file `web-surface-generic-styling-ratchet` (three tests), which names a comparison with 'customer' in the
preview of `OUTSIDE-1`. **Both have to be settled before the full CI.**

## Not checked
The full CI, the pairs of blocks, preflight, `record-claim-fidelity`, `test-lock-observability`, the signed-in browser suite, a phone's width,
the demo. More than one live booking of one role. Seen in Chromium: a list and three record pages with amounts; reasons mostly as text only.
