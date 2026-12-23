# BILLING-FOLLOWUPS-1 — a rolled-back fee no longer stops time; no day is billed twice, whatever order rules change in; quantities refused in words

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51199509367
Branch `packet/BILLING-FOLLOWUPS-1`, with `packet/BATCH-253` `3fe4ec9f6` and `claude/older-controls-254` `a970f63e3` merged in. Money: Critical. No new permission or grant, no reader rung, no new setting. Stops: none.
**Migration `0239_billing_line_covers.sql`** (BATCH-255); no control points at it, the number stands only in `docs/design-notes/BILLING-1-s3b.md` and here.

## What was missing (rounds 0 and 1, kept)
- **N2.** Time and a fee billed, the fee rule rolled back: later time was refused. **N3.** Quantity zero: "semantic operation execution failed". **N5, silent.** A plan ID used again: the old week billed twice.
- **Round 1 B1, silent.** A daily price replaced by a flat weekly one billed an invoiced week again.
- Built then: old charges are compared by the work they billed, read from their own stored `occurrence`; days a plan that is gone billed are not billed again; a draft that carries a charge no rule refreshes takes no new line; N3 has sentences.

## Review round 2 (REVISE at `99d6c6b26`), kept
- **B1, silent:** a first week voided and billed flat was billed again by the day when the daily rule returned. Each line now stores the days its amount is for (`covers`), worked out when it is drafted (`runningCover`); a total that also corrects billed days covers all its days; a line with no stored days covers every day up to its end.
- **One question, one place:** `refuseChargedBefore` over the pure `chargedBefore`, asked by Generate, the preview and the charge so far. **B2:** a withdrawn or voided line still counts as having stood beside the old fee. Ways out name only what works.

## Review round 3 (REVISE at `902d75dd4`)
- **B1, silent, reproduced on PostgreSQL before the fix:** 210.00 for a week by the day, the start moved a week later, the daily rule replaced by a flat week: 180.00 drafted for the same week.
- **Cause.** The daily total had set the 210.00 against the week that now comes first; that is stored nowhere, and the old line still named the week before.
- **Fix.** A standing charge of a rule that is gone counts for EVERY day until it is voided once any of its days is one the record no longer runs on (before its start, after its end, not in use, or paused: `runDays`). The refusal names the charge, says why, and offers the void.
- **Pressed by a person?** Moving the start: yes, by the order's own edit, also after the invoice. Correcting the hand-over: NOT on a role made in Customize, which has no such action; only a hand-built release has "correct actuals". That test therefore writes the corrected use into the table; everything else in it is pressed.
- **Found by the wider generated test, not by the review:** (a) the daily rule's OWN old charge is set against another week in the same way, so a week stood paid under both rules and Generate said "nothing due": now refused too; (b) a lowered quantity frees an amount just as a moved date does: a charge for another quantity than now also counts for every day. The quantity is kept in the line's stored fence.
- **One rare order is still billed once too often (review round 4, point 1; owed: BILLED-BESIDE-1).** Day price and flat week both bound and both billed week one; the flat rule retired; the quantity changed; week two billed by the day; the day price retired and the flat rule bound alone: 175.00 is drafted for week two too, because a line that corrects two weeks counts as having "stood beside" the old rule for both.
- **N1, reproduced:** time beside a weekly fee billed in advance stopped for good when the fee rule was retired. Two rules drafted by ONE press stood side by side, so the time goes on, also when that press found no time to add (0239 also reads the press of a charge). Every refusal that offers a void now says the voided charge is not billed again until its rule is back.

## The generated tests (rules and account in `test/helpers/billing-orders-world.ts`)
- `billing-cover-orders` (as before): every order of five steps with fixed dates, 19,647 orders, 6,615 records, 17 s.
- `billing-dates-orders` (new, 51 s): adds start moved earlier and later, end set and moved, hand-over corrected, return recorded, corrected and undone, and a fee in advance beside time. Every order of FOUR steps from a fresh record and from one or two billed weeks (44,500 orders, 13,493 records), and 4,500 orders of nine by a fixed seed.
- Its account counts days from its own prices and dates and never reads the engine's: after a press that drafts, the days paid for are never more than the finished days the record runs on; when nothing more is due, exactly those; every way out is followed. A failure prints the order.

## Controls (`test/evidence/BILLING-FOLLOWUPS-1.expected-red.json`, 19)
- New, run red and restored: `bf1-moved-start-billed-again` and `bf1-corrected-hand-over-billed-again` (B1, PostgreSQL), `bf1-own-moved-total-forgotten`, `bf1-other-quantity-forgotten` (generated test), `bf1-press-beside-forgotten` (N1).
- Run red again this round: `bf1-first-week-billed-twice`, `bf1-other-kind-of-price-billed-twice` and `bf1-withdrawn-line-forgotten` (both re-pointed; the second stayed green on its PostgreSQL test, where one press drafted both, so it now names the unit case only its own check catches), `bf1-replaced-line-vouches`, `bf1-correction-days-forgotten`, `bf1-unread-days-billed`, `bf1-rolled-back-time-billed-twice`.
- Red in round 2, NOT run again, text still in place: `bf1-preview-offers-billed-week`, `bf1-charge-so-far-unchecked`, `bf1-reused-plan-id-billed-twice`, `bf1-fee-twice-under-another-plan`, `bf1-fee-twice-after-new-go-live`, `bf1-time-on-held-back-draft`, `bf1-rolled-back-fee-stops-time`.
- Older ones on the changed files, for the orchestrator: those of `BATCH-251L`, `BILLING-MANY-1`, `BILLING-1-s3b`, `BILLING-BINDINGS-1B2`, `BILLING-SUPPLY-SEAM`, `RUNNING-CHARGE-2`, `RENTAL-FORMS-1`, `PRICE-FORMS-2`.

## Gates (lane, Node 22.22.2, sandbox PostgreSQL 16, zone data `zone-data/icu`)
- PostgreSQL, 28 files, 145 passed, 0 failed: `billing-start-moved`, `billing-hand-over-corrected`, `billing-advance-fee-retired` (new, 1 each; shards 237 to 239) and the 25 files of round 2 (`billing-*`, `charge-so-far*`, `rate-price-form`, `customer-price-form`, `builder-line-billing`, `rental-invoice-journey`, `task-journal-labour`).
- `migrations.test.ts`: 7 of 10 against the committed snapshot. The three name schema drift; the drift is only the order of two overloads of `attest_booking_approval` in this sandbox: the same lines, and 10 of 10 with this sandbox's order. The committed order is kept.
- Billing unit and integration files 205/0; typecheck; build typecheck; eslint and prettier on touched files; `regen-shared --check`; `pack-postgres-shards --check`; `expected-red validate`.
- Architecture 398/6: the six (three container tests of the pre-lock guard, `matrix lock and legacy-process waits`, two `cannot record its lease`) are the ones round 2 named; they need real Docker or fail the same way before this packet.

## Not verified
- Full CI; the architecture tests that need real Docker. A press in a signed-in browser. The full-replay snapshot was not regenerated.

## Listed, not done
- A running total nets: too much billed for one week is set against the next, so that week is never on a line of its own. Under one rule the sum is right; beside a rule that is gone it is now refused.
- Still refused in words, because nothing stored shows the two stood together: time beside a fee in advance when no press ever drafted both for it. Cases: the fee alone was billed and its rule retired before any time was due; or the fee's last charge was drafted by a press that had no time due (a monthly fee beside weekly time).
- A pause or a late hand-over that was there from the outset also makes an old charge count for every day. It can refuse more than needed, never less.
- When the record now runs on no finished day at all, the old invoice stands and nothing is due; it needs a credit.
- Review notes 2 to 4 (an archived draft of a gone rule still counts; "issue, then void" offered for a draft whose return or parent changed; a gone draft on another invoice type): loud, not done.
- A meter charge whose plan is gone is compared with meters only (the stored charge names no stream), as ruled.
- A plan bound again with CHANGED terms refuses `billing.pricesReplaced`; which price then holds is the owner's. A one-off fee under another component ID is charged again (ADR-0083). A blank quantity with one binding is still a raw error. No screen lists drafts held back by an old fee.

## Joining RATE-CARD-1 (after this packet), in `charge-so-far.ts`
- `untilNothingIsDue` returns BOTH `drafting` (`BillingChargeLine[]`, every period) and its `reasons`. The second `refuseChargedBefore` still needs, per rule, `lines: drafting`, `runs`, `quantity`, `presses` and `withdraw`; dropping one bills silently or stops time.
- Keep the read of charges under rules that are gone (`others`), and `days`, which splits a total only beside such a charge.
- Its extra covers in `calculate` must be skipped when `owedThrough` asks. With a four-week price the fourth week costs nothing and has no line: test a weekly fee rolled back beside it, and "why this rate" on a first week voided and billed again.

## Decisions
- A migration, though the review saw none needed: the ruling asks for the days really charged, and they cannot be worked out later for a rule that is gone.
- Where a total also corrects billed days, all its days count. It can refuse more than strictly needed, never less.

## Test it yourself
1. `node --import tsx --test test/unit/billing-dates-orders.test.ts` (about a minute).
2. With PostgreSQL (four to five minutes each): `billing-start-moved`, `billing-hand-over-corrected`, `billing-advance-fee-retired` in `test/postgres/`.
3. In Customize: bill one week by the day and issue it. Move the order's start a week later. Roll the rule back, bind a flat weekly price, press Generate: refused, naming the 210.00. Void it, Generate: 180.00, once.
