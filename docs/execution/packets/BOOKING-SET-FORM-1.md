# BOOKING-SET-FORM-1 lets a company create a set of bookings in Customize

Status: READY FOR JOIN
CI tier: pull request
- A person can put two bookings together, for example a driver and a vehicle. The set lets the company hold, confirm or cancel them together. Declaring it makes no booking. A second person approves the change.
- A company could edit a set on the form but needed the assistant to create one. The form can now create it on any record type with two or more bookings. The calendar shows what is booked.
- Signed-in users still need the installer to have enabled both the booking change and the calendar change. This packet opens neither. No new permission, login, migration, table or database function.

**General blocks.** The same form, ordered choices, calendar and set of bookings work for any type. The examples use invented types and role names.
**Branch.** `packet/BOOKING-SET-FORM-1` begins at `c31be8810a` on `packet/OPEN-MORE-1`. The critical question is what a person who cannot read a type gets to see or change.

## Decisions
1. When no calendar covers the chosen roles, the form creates one with those roles and the same name as the set. Existing calendars stay as they were. Both the form and assistant use `draftBookingSet` and `draftResourceRowsRevision`.
2. `fromDesign` makes the live design available to forms that need it. The service returns a general refusal if evaluating the change mentions a type the person cannot read. The number of slots in an ordered choice can follow the offer.
3. The person can submit only an offered act and roles. `hiddenIds` filters bookings with hidden owners or resources, and any set containing such a booking. A request written by hand cannot bypass those checks.
4. Names in other scripts, and names beginning with a number, get permanent keys too. Two names with the same key require another name.
5. `everyKindOpened` lets a set and its calendar appear in the same change when both are open. Allowing a change of times must be proposed separately.

## Evidence and review
- The first review of `147a2b56a5` found that a hand-written request could expose a hidden record type or end its set. The form could also offer a booking of a hidden type. The fix at `16c63cad3c` checks the offer, hides affected bookings and sets, and filters errors from the full design.
- The earlier lane reported the build, both type checks, lint, formatting, names, generated files and 1,446 unit tests over 88 files. It also passed the staff tests for trips, buttons, new trips and open kinds. Its customization upgrade timed out and three container checks lacked Docker.
- The lane’s update at `650a93b8b5` reports a repeat build, both type checks, 1,049 unit tests, `staff-booking-set`, `staff-customize-page`, `programs-signed` and all five controls. These cover the offered roles, separate change of times, submitted choices, hidden sets and errors naming hidden types. The related `part-open-set-of-parts-alone` had been checked earlier.
- Run 53109790176 failed because the test's set “Whole” also matched the ordinary “Whole number” choice. The combined repair at `90e4ba86b9` gives the set and its IDs the unique name “Plivox”. It retains the short diagnostic excerpts of `650a93b8b5` and checks scripts as well as other markup. The owner must see the set. The full page and form for a colleague without access must contain neither its name nor the hidden role.
- At `90e4ba86b9`, run 53111162796 passed the signed-in booking set test. Formatting and lint passed for the changed test. All 10,416 controls in 881 files named live text.
- The record check resolved 17 paths and three symbols, with the existing duplicate `BILLING-RULES-REDO-1` in the ledger. Independent review of the combined test remains due.

## Limits
- A missing calendar approval still comes to light after the form is filled in. A change that sets up the wrong membership can be ended later, though its name stays reserved.
- “Book the new times” moves the booking named by a link on the work plan. An unrelated booking keeps its hours unless it follows the same dates. The review explains this before confirmation.
- Adding to or ending a set is still done by the assistant. Each booking requires sight of both types.

## At the join
- Keep the shared form's `placesOf` callers in step with its offer argument. Its PostgreSQL suite number 911 is provisional. Build and type checks of the combined tree remain due.

## Test it yourself
As a signed-in owner choose a type with two bookings in Customize. Select “A new set” and name the set and its roles. Ask a second person to approve it. Reopen the form, allow time changes, then add “Book the new times” to the page. Check the review of which hours move before confirming.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BOOKING-SET-FORM-1", "base": "c31be8810a8d7e30d65b5a4062b24948c866d362", "head": "90e4ba86b9b03b0e43f506053b68b3dc7a49cebc",
 "changedPaths": [
  ".github/workflows/ci.yml", "apps/api/src/staff-customize.ts", "apps/web/src/customize-screen.ts", "package.json",
  "packages/customization/src/booking-set.ts", "packages/customization/src/change-kinds/booking-set.ts", "packages/customization/src/change-kinds/builder.ts", "packages/customization/src/change-kinds/descriptor.ts",
  "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/staff-review-kinds.ts", "scripts/run-matrix.sh", "test/evidence/BOOKING-SET-FORM-1.expected-red.json",
  "test/evidence/PART-OPEN-1.expected-red.json", "test/helpers/staff-forms.ts", "test/postgres/staff-booking-set.test.ts", "test/unit/booking-set-times-customize.test.ts",
  "test/unit/staff-customize.test.ts"
 ],
 "symbols": [
  {"path": "packages/customization/src/booking-set.ts", "name": "bookingSetAct"},
  {"path": "apps/api/src/staff-customize.ts", "name": "hiddenIds"},
  {"path": "packages/postgres-provider/src/staff-review-kinds.ts", "name": "everyKindOpened"}
 ]}
```
