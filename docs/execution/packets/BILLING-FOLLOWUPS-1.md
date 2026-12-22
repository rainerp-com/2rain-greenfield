# BILLING-FOLLOWUPS-1 — a rolled-back fee no longer stops time; no day is billed twice, whatever order rules change in; quantities refused in words

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BILLING-FOLLOWUPS-1`, with `packet/BATCH-253` `3fe4ec9f6` and `claude/older-controls-254` `a970f63e3` merged in. Money: Critical. Migration 0241. No new permission or grant, no reader rung, no new setting. Stops: none.
**Joiner:** the stream must be contiguous, so this branch does not start a database until 0231 to 0240 are beside 0241. Every gate below ran with the file named 0231 in a copy; nothing else differed.

## What was missing (rounds 0 and 1, kept)
- **N2.** Time and a fee billed, the fee rule rolled back: later time was refused. **N3.** Quantity zero: "semantic operation execution failed". **N5, silent.** A plan ID used again: the old week billed twice.
- **Round 1 B1, silent.** A daily price replaced by a flat weekly one billed an invoiced week again.
- Built then: old charges are compared by the work they billed, read from their own stored `occurrence`; days a plan that is gone billed are not billed again; a draft that carries a charge no rule refreshes takes no new line; N3 has sentences.

## Review round 2 (REVISE at `99d6c6b26`)
- **B1, silent, reproduced on the merged base before the fix:** two weeks invoiced by the day, replaced by a flat price, week one voided and billed flat (180.00), the daily rule put back: Generate drafted a third charge, 210.00, for week one.
- **Cause.** Time is one running total; its line was labelled from the earliest standing line, and the checks trusted that label.
- **Fix, for the class.** Each line now stores the days its amount is for (`covers`, 0241), worked out once when it is drafted (`runningCover`): the total is rated again at the instants the standing lines leave open (`owedThrough`), and the difference is split into those days. A week at no price is not among them. When the line also corrects billed days, no single day owns the amount, so it covers every day of the total. A line with no stored days covers every day up to its end: refused, never billed again.
- **The label is corrected too:** a voided first week is billed again as 1 to 8 December, not as a "supplement" of a later week.
- **One question, one place.** `refuseChargedBefore` (`billing-generate.ts`), over the pure `chargedBefore`, is asked by Generate, the preview and the charge so far. The preview is shown only after it. The charge so far now also reads the charges of rules that are gone, and asks over every period it follows. BATCH-251L's `unaccountedLines` stands where it stood.
- **B2, reproduced:** time drafted beside a weekly fee, the fee rolled back, the record edited: refused, with a way out that did not work. Now a component may go on when its own charge stood at the same time as the gone one, also if that line is withdrawn or voided since. A line released before the gone charge came never counts (`suppliedAt`, `releasedAt`, read by 0241).
- **Found by the generated test, not by the review:** with TWO weeks drafted beside the fee, fixing only the withdrawn line still stopped at the second week.
- **Ways out.** The sentence names the earliest charge with its currency, how many more there are, and only what works: void; issue the draft, then void; or, for a draft whose record changed, only "put the earlier billing rules back". It says when voiding takes back another charge whose rule is gone.
- **Approver's text:** every rule that drafts says it also bills earlier dates, and that a record billed for those dates under a rule no longer bound is refused until that invoice is voided or that rule is bound again.

## The generated test (`test/unit/billing-cover-orders.test.ts`)
Every order of up to five steps (draft, bill, change the rule, roll back, retire, void first, void last, edit, change the quantity) over two finished weeks, from a fresh record and from two billed weeks; two prices that replace each other, then a weekly fee beside time. Equal records are visited once: about 19,600 orders, 6,500 records, under 15 seconds. It keeps its own day-by-day account and never reads the engine's. After each step: no day charged at both prices or twice by one rule; pressing until nothing is due bills every finished day or refuses by name; every refusal's way out is followed until it leads out. A failure prints the order.

## Controls (`test/evidence/BILLING-FOLLOWUPS-1.expected-red.json`)
Run red and restored in the sandbox, 14 of 14 of this packet's and 13 older ones on the files changed here:
- New: `bf1-first-week-billed-twice` (B1), `bf1-preview-offers-billed-week`, `bf1-charge-so-far-unchecked`, `bf1-withdrawn-line-forgotten` (B2), `bf1-replaced-line-vouches`, `bf1-correction-days-forgotten`, `bf1-unread-days-billed`.
- Re-pointed: `bf1-reused-plan-id-billed-twice`, `bf1-other-kind-of-price-billed-twice`. Unchanged: `bf1-rolled-back-time-billed-twice`, `bf1-fee-twice-under-another-plan`, `bf1-fee-twice-after-new-go-live`, `bf1-time-on-held-back-draft`, `bf1-rolled-back-fee-stops-time`.
- Others: `b251l-dropped-component-refused`, `bm1-rolled-back-plan-known`, `bm1-quote-only-plan-known`, `bm1-coverage-read-before-lock`, `rc2-billed-time-once`, `rc2-every-unbilled-period`, `rc2-stale-draft-once`, `rf1-preview-writes`, `rf1-period-charged-again`, and the four `s3b-*` on `billing-charge-set.ts`.

## Gates (lane, Node 22.22.2, sandbox PostgreSQL 16, zone data `zone-data/icu`)
- PostgreSQL, 25 files, 142 passed, 0 failed: `billing-first-week-voided` 1, `billing-weekly-fee-rolled-back` 1 (both new), `billing-price-kind-replaced` 3, `billing-plan-id-reused` 3, `billing-fee-rolled-back` 8, `billing-binding-rollback` 11, `billing-many-bindings` 12, `billing-many-possession` 1, `billing-drafts` 8, `billing-binding-possession` 16, `-button` 5, `-interval` 4, `billing-supply-posting` 3, `-tax` 5, `billing-terms-cycle-journeys` 6, `billing-terms-quote-gateways` 1, `charge-so-far` 8, `-periods` 3, `-possession` 6, `-at-end` 3, `rate-price-form` 9, `customer-price-form` 15, `builder-line-billing` 4, `rental-invoice-journey` 5, `task-journal-labour` 1.
- After that run one commit changed only the charge so far (it splits days only beside a charge of a rule that is gone): its four files and the two new ones ran again on the final code, all green. The page of 25 records of 26 unbilled weeks, one after the other on a quiet machine: 1.4 to 1.6 s on BATCH-253, 1.1 to 1.4 s here.
- Billing unit and integration files 222/0; typecheck; build typecheck; eslint and prettier on touched files; `regen-shared --check`; `pack-postgres-shards --check`; `expected-red validate`.
- Architecture: every file but `dependency-boundaries` 375/3; the three (`matrix lock and legacy-process waits`, the two `cannot record its lease`) need real Docker or fail the same way before this round. `dependency-boundaries`: its three container tests need real Docker, the rest pass. The first-party name guard refused a new domain import in the provider; the review now hands the split back instead, the baseline is untouched.
- Schema snapshot regenerated for 0241; the full-replay snapshot does not change.

## Not verified
- Full CI; the architecture tests that need real Docker. A press in a signed-in browser. The order of two overloads of `attest_booking_approval` in `db/schema.snapshot.json` differs in this sandbox; the committed order is kept, only 0241's changes are taken.

## Listed, not done
- A running total nets: too much billed for one week (a quantity lowered after the invoice) is set against the next week, so that week is never on a line of its own. The sum is right. As before this packet.
- A weekly fee billed in ADVANCE and rolled back before the time beside it was first billed: that time is refused for the shared days, in words.
- A meter charge whose plan is gone is compared with meters only (the stored charge names no stream), as ruled.
- A plan bound again with CHANGED terms refuses `billing.pricesReplaced`; which price then holds is the owner's. A one-off fee under another component ID is charged again (ADR-0083). A blank quantity with one binding is still a raw error. No screen lists drafts held back by an old fee.

## Decisions
- A migration, though the review saw none needed: the ruling asks for the days really charged, and they cannot be worked out later for a rule that is gone.
- Where a total also corrects billed days, all its days count. It can refuse more than strictly needed, never less.

## Test it yourself
1. `node --import tsx --test test/unit/billing-cover-orders.test.ts` (15 seconds).
2. With PostgreSQL (four to five minutes each): `test/postgres/billing-first-week-voided.test.ts`, `test/postgres/billing-weekly-fee-rolled-back.test.ts`.
3. In Customize: bill two weeks by the day and issue both invoices. Roll the rule back, bind a flat weekly price, press Generate: refused, naming the first invoice. Void it, Generate, issue the 180.00. Roll back, bind the daily rule again, Generate: refused, naming the 180.00. Nothing is drafted for week one.
