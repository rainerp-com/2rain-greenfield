# HIRE-RIGHT-1: six faults a database run found in hiring

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/HIRE-RIGHT-1` from `packet/BATCH-263` `fe176fb12`, with `packet/PROOF-1` merged (tests only). Critical: bookings, stock, money. Released from the hold by the owner on 2026-12-23, for exactly this gap.
Trades that use it: equipment or vehicle hire, and repair shops (a loan unit, a job's invoice). No trade word is in the code.

## Claims, each with its cause
1. **A hand-over typed after the agreed end (S20).** The press itself settled the booking as "no show", one revision on, and then refused the page's revision. For Hand over only, the revision before the clock's own step is accepted (0279). The time stays inside the agreed hours and the role's days; stock and rent take the time typed, once: 90.00. If something else settled it first, the page still offers Hand over, beside Hold. Same operation, same right. Had another customer the unit since, it is refused and named, as far as the person may read.
2. **8 days and 12 hours (S10): the engine is right.** That plan says `prorate` for a part week, which is defined as pro rata of the active time: 350.00 x 8.5 / 7 = 425.00. The scenario counted started days, a rule its plan does not state. A plan with a day of 50.00 charges them: 450.00. Both stand in `billing-rules.test.ts`; no money changed.
3. **A unit in repair, booked for later (S16).** A new tick beside a stage that stops bookings, off unless chosen. A booking that begins later is made after "P-3 is In repair now"; one from now on, the hand-over and an exchange are refused, and the hand-over says the stage. Sending a booked unit there names who waits, before the yes. A stage without a way out (written off) cannot be ticked, and the form says so. Which of the others pass is the owner's to say: "lost" with a way back looks like "in repair" to the program, so the form warns, and the hand-over is refused either way.
4. **The hire's own end (S18).** Where Hold takes its hours from two dates of the record, those dates are the booking's while it is held, confirmed, in use, or over and still open to a late hand-over. The writer takes the record's row lock first, then reads the bookings; Hold and Hand over take the same lock. Another value is refused with the way out; the form leaves the two fields out and says why. One question, `booking_may_go_out_late`, decides both the late hand-over and this.
5. **The box nobody answered (S43)** is "not yes" in every rule an owner writes, on saving too. "Must be answered" still fails on it. Nothing stored is written.
6. **Refused Void and delete (S44, REPAIR S2 a, f)** say the amount applied and what to release first; that the unit is out or booked; or which kind of record still names it, to a person who may read that kind.

## Shipped rules that read a yes/no
Owner's rules in the shipped application: none (0 formula rules, a test holds that), so none begins to refuse. Its own code reads four yes/no fields, none through this evaluator and all unchanged: "On credit hold" (only a real yes holds, `credit-read-model.ts`), "Priced only from lists", "Counter sale" (a list filter on yes) and "Default entity" (always answered). Workflows, tones and filtered totals never took an empty box as yes and are unchanged. The comparison form and the approver's text say "A yes/no that is not answered counts as no".

## Bytes, readers, migration
- Migration 0279 replaces six functions whole (three of 0131, `booking_linked_state` of 0277, `booking_apply` and `booking_owner_live` of 0278; changes marked HIRE-RIGHT-1) and adds three. No table and no right for a person. Reader 215, only for a release with the new tick. Numbers are provisional.
- The app and demo releases compile to the committed bytes (`check:app-release`, `check:demo-release`). The tick adds one key and nothing else (test).

## Decided
- S15 says refused for tomorrow, S16 accepted for Monday. Nothing recorded tells them apart: accepted, with the warning.
- A real no-show that is to be hired again: hold it for the new hours first, then put the dates to them. From then on the old booking is not handed over any more.
- Limit: units booked together (a group) or by kind are not handed over late. Their dates stay kept all the same, until they are held again. An extra Hold closes the older booking for good; the page says so before it.
- 4 holds only where the owner chose "Hold takes its hours from the dates". Without that link nothing says the dates are the booking's.
- Two older tests changed a booked order's date and read "The booking was not moved". By this brief the date is refused: they now test that, and the note where other hours were chosen at Hold.
- Controls of 0131, 0277 and 0278 whose text moved now name 0279; three web controls follow their reworded line.

## Review round 1 (REVISE at ff70f5d7a), both cured
B1: two people at once, a date cleared while the unit is held. **The records of a company were safe already:** `readRecordCompany` locks the row before any write, whatever the field. The line added here is a second lock; the test with two connections, both ways round, stays, and its control is dropped because it could not go red (run: it survived). B2: the end of an over booking could be typed past the next customer and the late hand-over still went through; refused now. Small points 1, 2 and 4 built, 3 is the limit above.

## Joined with BATCH-266 (by hand; accepted at 884eadef0)
`lapsed` of `booking_linked_state` stays ONE object, filled only when `booking_may_go_out_late` says yes; `booking_fulfil` is 0278's, untouched. A delivery written down late, before and after the clock settled the booking: out 3 days, 1 down, 90.00 a day = **180.00**, again 180.00 at a second press (`hire-right-delivery.test.ts`).
Found by running the joined tree, and cured: an opened record and a linked step did not know the words of the two new refusals; PROOF-1's S13, S21, S37, REPAIR S1 g and MAKE 33 still described the program before FEE-28-1, DELIVER-UNIT-1, CREDIT-AHEAD-1 and BILLED-CHARGE-1; two unit tests pulled in the database helper, so names and steps now stand in files of their own.

## For the join into BATCH-268
- BATCH-266 has taken BATCH-265 since: this migration then becomes 0284 (0279 is taken there; its last is 0283), and the controls that name it follow.
- S29 (closing the hire of a lost unit) is not cured here; its test still says TODAY WRONG.
- HIRE-CORRECT-1 replaces `booking_apply`, `booking_owner_live` and `booking_guard_fixed_unit` too: keep both sides, marked. Its "Change dates" must move the booking before the record's dates, or 4 refuses it; then its button is the way out to name in `booked-dates.ts` and on the form.
- PROOF-1's shard limit (more than 301) is still open; this packet adds two files.

## Controls (`test/evidence/HIRE-RIGHT-1.expected-red.json`)
15, each red for its declared reason and restored: `only-behind-the-clock`, `late-hand-over`, `in-repair-not-handed-over`, `lost-not-for-later`, `dates-with-the-booking`, `over-keeps-the-dates`, `left-behind-stays-closed`, `late-delivery`, `who-had-it`, `delete-says-why`, `void-says-why`, `empty-is-not-yes`, `empty-is-no-hold`, `lasting-stage-not-offered`, `older-program` (all `hire-right-…`). After them only tests and the two lists of refusal words changed. `validate`: OK, 6,461 entries.

## Gates (sandbox PostgreSQL 16 en_US.UTF-8, Node 22.22.2)
- PostgreSQL on the joined tree: 49 files pass, among them this packet's two, all eight of PROOF-1, and the neighbours in booking, linked steps, deliveries, down time, exchange and three-in-one. Two were killed for memory in between and passed alone. `migrations` 10/10 and `check:schema` with a cluster in the sort order of GitHub's picture.
- Unit: every file. In the shared run six tests failed: three were faults (cured, rerun green), three ran out of time or memory and pass alone.
- Architecture: 418 pass, 8 failed. Two were this packet's (the database helper) and are cured; the other six fail on BATCH-266 here too (no real Docker, root).
- Typecheck, eslint, prettier, `regen-shared --check`, `check:app-release`, `check:demo-release`: clean.

## Not verified
- The older controls whose text moved (0131, 0277, 0278, three web lines) were re-pointed and validated, not run red again.
- The whole PostgreSQL suite and the CI matrix: the batch's full run does them.
- Bookings by kind and by group: typed late they are refused as before (a limit, above).

## Test it yourself
1. Book a unit for two days, wait until the end has passed (or book one by the hour), press Hand over, type when it really went and a note, confirm. It is out from that time, and the rent starts there.
2. In Customize, "When can ... not be booked?": tick "In repair" and "can be booked for later". Send a unit to repair, hold it for next week: the page warns and accepts. Try to hand it over while it is in repair: refused.
3. On a rule "On hold must be no", agree a hire for a customer whose box is empty: it goes through.
4. Pay an invoice and press Void: it names the amount and says what to release first.
