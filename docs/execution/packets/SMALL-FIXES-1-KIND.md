# SMALL-FIXES-1-KIND: one thing by its name or by kind, never both, on a record without lines

Status: CODE FINAL
CI tier: pull request
Branch `packet/SMALL-FIXES-1-KIND` from `packet/COUNT-BUTTON-1` 447ddddcf2 (accepted). No migration, function, right, login, table, page, setting or package. Nothing is opened.
**RULE ZERO. Which blocks make this?** The buttons of a booking role with "Ask by kind", which a company puts on its own records in Customize. No type, trade or role is named in the code; proven on made-up jobs, jigs and job lines.

## In plain words
1. A job that is no line takes one jig only. It could still hold one by its name and ask for one more by kind. Then "Choose the jig" was refused for every jig, until one of the two was cancelled, and a jig was kept from everybody meanwhile. Now the second one is refused at once, whichever comes second, with a sentence that says what to do.
2. On such a record "Hold by kind" no longer asks "How many" (only 1 goes through), and "Choose the ..." no longer asks for another line (there is none).
3. On the lines of a record all stays as it was: a line may have both, and both boxes stand there.

**Decided:** may such a record hold both? No. `kindNeedsLines` already says that it takes one only, because it has no lines.

## How
- `booking-capability-executor.ts`: after a Hold is written, in its own transaction, the live bookings of the record are read (`booking_owner_live`, which asks for the right to read them). If both slots of the role are taken, `booking.kindBesideName` takes the Hold back. The booking engine holds the record's bookings by then, so of two presses at the same moment one goes through. Every door that holds comes through here: page, workflow, assistant, API.
- `needlessInputs` (`booking-task.ts`) finds such a Task by `neverAnswered` of COUNT-BUTTON-2. The design keeps both boxes and its bytes, so no upgrade is touched. The count is sent as 1; the other line is sent as left empty (left out altogether, the press failed: found by pressing it over the page).

## Controls (`test/evidence/SMALL-FIXES-1-KIND.expected-red.json`, 4), each run red and restored here
`sf1k-both-held`, `sf1k-lines-refused-too`, `sf1k-asks-how-many`, `sf1k-asks-onto-another`.

## Gates (this sandbox: PostgreSQL 16, Node 22.22.2)
- PostgreSQL: `count-button` 1 (both directions, two at once, a line with both, and Hold by kind and Choose pressed over the page to the end), `kind-count` with `-shared` 8, `kind-count-doors` with `batch-277-kind-bare` 10, `batch-277-kind-races` with `booking-slot-ui-tasks` 8; none failed.
- `count-button` (unit), both `refusal-words`, `general-blocks`, `proof-refusals`: 29, none failed. Both type checks, eslint, prettier, `regen-shared`: clean.
- Not run: the whole suites, a browser (pages were pressed over HTTP).

## Not covered
- A record that holds both already keeps both. Cancelling one of them helps, as before.
- Somebody who may hold but may not read the bookings of the record is not stopped, and not told: it stays as it was for them.
- A Hold as part of a group (kit), and a use that is recorded afterwards, are not asked. The second is a fact that has happened.
- A company's own button on such a Task still shows the boxes its owner gave it.
- "Hold ..." by name still stands on a job that has asked by kind, and is refused when pressed.

## Test it yourself
On a record type without a parent, give a role "Ask by kind". Hold one by kind, then try to hold one by its name: it is refused and says why. Press "Choose the ...", pick one: it is booked by its name.
