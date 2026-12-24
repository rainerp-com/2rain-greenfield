# HIRE-RIGHT-1: six faults a database run found in hiring

Status: IN PROGRESS (code final; gates running)
CI tier: pending full
Branch `packet/HIRE-RIGHT-1` from `packet/BATCH-263` `fe176fb12`, with `packet/PROOF-1` merged (tests only). Critical: bookings, stock, money. Released from the hold by the owner on 2026-12-23, for exactly this gap.
Trades that use it: equipment or vehicle hire, and repair shops (a loan unit, a job's invoice). No trade word is in the code.

## Claims, each with its cause
1. **A hand-over typed after the agreed end (S20).** The press itself settled the booking as "no show", one revision on, and then refused the page's revision. For Hand over only, the revision before the clock's own step is accepted (0272). The time stays inside the agreed hours and the role's days; stock and rent take the time typed, once: 90.00. If something else settled it first, the page still offers Hand over, beside Hold. Same operation, same right. Had another customer the unit since, it is refused and named, as far as the person may read.
2. **8 days and 12 hours (S10): the engine is right.** That plan says `prorate` for a part week, which is defined as pro rata of the active time: 350.00 x 8.5 / 7 = 425.00. The scenario counted started days, a rule its plan does not state. A plan with a day of 50.00 charges them: 450.00. Both stand in `billing-rules.test.ts`; no money changed.
3. **A unit in repair, booked for later (S16).** A new tick beside a stage that stops bookings, off unless chosen. A booking that begins later is made after "P-3 is In repair now"; one from now on, the hand-over and an exchange are refused, and the hand-over says the stage. Sending a booked unit there names who waits, before the yes. Only a stage that passes by itself is offered: never one without a way out, or with an action straight into one (lost, written off).
4. **The hire's own end (S18).** Where Hold takes its hours from two dates of the record, those dates are the booking's while it is held, confirmed or in use. The writer refuses another value under the record's lock; the form leaves the two fields out and says why and what to do.
5. **The box nobody answered (S43)** is "not yes" in every rule an owner writes, on saving too. "Must be answered" still fails on it. Nothing stored is written.
6. **Refused Void and delete (S44, REPAIR S2 a, f)** say the amount applied and what to release first; that the unit is out or booked; or which kind of record still names it.

## Rules that read a yes/no
The shipped application has 0 formula rules (a test holds that), so none begins to refuse. Workflows, tones and filtered totals never took an empty box as yes and are unchanged. The comparison form and the approver's text say "A yes/no that is not answered counts as no".

## Bytes, readers, migration
- Migration 0272 replaces six functions whole (0131, 0139 and 0254 bodies; changes marked HIRE-RIGHT-1) and adds two. No table and no right for a person. Reader 215, only for a release with the new tick. Numbers are provisional.
- The app and demo releases compile to the committed bytes (`check:app-release`, `check:demo-release`). The tick adds one key and nothing else (test).

## Decided
- S15 says refused for tomorrow, S16 accepted for Monday. Nothing recorded tells them apart: accepted, with the warning.
- "Lost" is recognised by its ways out, not by its name. So a repair stage with "Write off" straight from it is not offered the tick; scrap it from another stage.
- 4 holds only where the owner chose "Hold takes its hours from the dates". Without that link nothing says the dates are the booking's.
- Two older tests changed a booked order's date and read "The booking was not moved". By this brief the date is refused: they now test that, and the note where other hours were chosen at Hold.
- Controls of 0131, 0139 and 0254 whose text moved now name 0272; three web controls follow their reworded line.

## For the join
- HIRE-CORRECT-1 replaces `booking_apply`, `booking_owner_live` and `booking_guard_fixed_unit` too: keep both sides, marked. Its "Change dates" must move the booking before the record's dates, or 4 refuses it; then its button is the way out to name in `booked-dates.ts` and on the form.
- PROOF-1's shard limit (more than 301) is still open; this packet adds one file.

## Controls (`test/evidence/HIRE-RIGHT-1.expected-red.json`)
@@CONTROLS@@

## Gates (sandbox PostgreSQL 16 en_US.UTF-8, Node 22.22.2)
@@GATES@@

## Not verified
@@NOT@@

## Test it yourself
1. Book a unit for two days, wait until the end has passed (or book one by the hour), press Hand over, type when it really went and a note, confirm. It is out from that time, and the rent starts there.
2. In Customize, "When can ... not be booked?": tick "In repair" and "can be booked for later". Send a unit to repair, hold it for next week: the page warns and accepts. Try to hand it over while it is in repair: refused.
3. On a rule "On hold must be no", agree a hire for a customer whose box is empty: it goes through.
4. Pay an invoice and press Void: it names the amount and says what to release first.
