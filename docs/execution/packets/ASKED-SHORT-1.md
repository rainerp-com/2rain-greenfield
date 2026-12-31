# ASKED-SHORT-1: asked for and not to be had

Status: BUILT
CI tier: pull request

Base: `packet/BATCH-301` at a7c40bb549. Critical: a migration, rights, bookings, stock. **First read: REVISE at 8753af04b5 (three musts, `reviews/ASKED-SHORT-1-1.md`). All are cured here; the difference needs its second read before it is joined.**

**A company turns it on** in Customize under "Changes on the page", for a type that books something or takes stock for its lines: for whom (a link) and what it would have been worth (an amount on it; where its lines take stock, the amount of a whole line). **It sees then** a ready list "Asked for and not to be had". **Without it** nothing is kept, and no page, date or bill changes. A dance school: 14 asks for a room on Tuesdays in May, 1,120.00 not earned.

**RULE ZERO. Which blocks make this, and can a company build the same?** One more source of the shared catalogue, for any list, report, notice or workflow. The choice widens a change that exists (`declareChangeHistory`), for the assistant's first call has no room for a new kind. An engine that refuses says what was short and knows nobody who listens (`packages/runtime/src/asked-short.ts`); the keeper knows no engine. No code names a trade or type.

## For the owner: everything new, checked against the picture of the database
| What | In plain words |
|---|---|
| Table `platform.asked_short` (0466) | One row for each ask: what, where, for which hours, how many asked and short, for whom, its worth, who asked and how often. No login reads or writes it; nothing in it can be deleted. |
| `platform.asked_short_keep` | Keeps one ask of the person signed in. It checks the company's choice, the person's right to that type of record (not that the record is one of their own: the program alone calls it), that the same ask is not there, that the amount of one record stands on one row, and the most for a day. For the pages' login. |
| `north_star_internal.asked_short_rows` | Tells the asks of the last 400 days on records this person may read. For the login that reads lists. |
| Inside only: `asked_short_open`, `asked_short_stays` | Which types this person may read; the guard against deleting. A guard that stood before also keeps a login that acts by itself from being written down as the person. |
| Said anew by one line each | `staff_member_closed_part`, `staff_part_waits`: from the text that stands. |
| New logins, roles, rights, clocks | None. |

**Stays closed in the real sign-in,** alone and in a set, in the program and in the database: this choice (`of: askedShort`).

## The cures of the first read
1. **One amount for each record.** It stands on the first row of that record; every other thing, hour, person or day has none, never 0.00. A sum never holds more than the record. For a type whose lines take stock the amount of the whole record is no longer offered, but the amount of a line: its share that was short, once for each thing on a record. As a line may also hold the price of one, Customize does not fill that in by itself. Two indexes hold the same in the database. Said in the source's words and to the approver.
2. **"Asked for", "How many short" and "Has it by now"** are told only to who may open the whole list of the things, and of the places; so is the worth, for beside the full price it tells the share.
3. **What a slip takes** is told in the unit its item is counted in.
4. **The three shoulds:** the count of what was free has an end of its own, one ask ends after 3 seconds, closing waits 10 at most; the sentence on `asked_short_keep` above is true now; a new column "Has it by now" for what is booked (empty for goods).

## What it does
- **Kept although the press is undone.** Once the refusal is on its way, an ask is written on a connection of its own, one after the other, three seconds at most each, fifty waiting at most. The person never waits. If it fails, that is noted in the server's log and the ask is lost.
- **What counts as an ask:** holding a thing or some of a kind, more or other hours for what is booked, a stage that holds stock, and goods a slip takes (asked for by the job, not the slip). Also what the page says before the yes ("confirming this one will be refused"), for most people stop there.
- **The same ask counts once:** same person, customer (or record, where none is known), thing, place and hours within 24 hours. The most that was asked for stands.
- **Nobody fills it:** 60 rows a person and 2,000 a company in 24 hours; the last row says that more was asked for.
- **Worth** is the amount as it stood, for the part that was short: 2 short of 5 is two fifths. Not counted or no amount: empty, never 0.00. It is read whoever asks, and told only to who may see that field.

## Rulings I made
A day is 24 hours from the first ask. An ask that is met later stays. Names of things and customers are told to who may see such names.

## Checks, on this code
- **PostgreSQL:** `asked-short` 12, `-kinds` 6, `-stock` 6, `-rights` 9, `-clicks` 1 (Chromium, a phone too), all green. Neighbours green: application-grants, closed-parts-in-sets, engine-grants-explicit, both trust-substrate, migrations, standing-authority, staff-open-sets, staff-open-kinds, kind-count, kind-count-doors, line-stock, line-stock-hold, line-stock-sets-shelf, booking-serving (3 skipped, as they need older programs), booking-edges-hold, waiting-stock-booked.
- **Controls:** 10, each red for its own reason and restored; new: one amount for each record, how many short, the unit of a slip, the amount of a line.
- **Both type projects** (postgres with 7 GB), lint, format, `regen-shared --check`, `check-expected-red.sh`, new document names: clean. 109 unit and architecture files most likely to be hurt, and the language ledger: green but `repository-hygiene` "matrix lock", which needs a real Docker.
- **Speed:** a refused press about 80 ms, the same with 50,000 rows stored. The list over 50,000 asks on 1,000 records: 0.5 s, with the statistics the database keeps by itself; just after so many rows came at once, without them, it can pass the 2 s of a page and say so. Before this it did so at 200 records.
- **Not run:** the whole suites (GitHub's), about 160 more unit files that only share a helper; the real sign-in (closed there); a workflow that runs over the source. Node 22.24.0, not 22.22.2.

## The notes FOR THE LANE
All read, with the board. The note of 31 December is carried out but for one part: my order says to push to this branch alone, so nothing was written on the board and **READ-ASKED-SHORT-1-2 is not recruited**: somebody has to ask for it, on the difference 8753af04b5 to the last commit here.

## Known limits
- An amount stands on the first ask of a record: if a later one was short by more, the row still tells the first share. The same customer asking on a second record is the first one's row, with the first one's amount.
- **A price by time is not taken as the worth**, only an amount on the record. The smallest general addition: let "Price of the time" say its price for given hours and which rights it rests on.
- A set of several things refused as a whole is not kept, nor what is reserved for the built-in sales order (it cannot be chosen), nor stock refused because a booking keeps it, a press of a workflow, or an ask by a customer outside. With "say so and book all the same" the booking is made, so nothing is kept.
- Hours moved by five minutes are another ask. More of what is booked says how many were asked for, not how many were short.
- A server that stops at that moment loses the asks that wait.

## For the joiner
Provisional: migration 0466 (the note asks for 0488 on, but the stream takes no gap on this base; it goes after the last text of the two lists of closed parts), reader 354, suites 930 to 934. The digests `schema` and `words` of `company-rule-pins.json` moved, for the change says more; whoever joins two such changes takes them again. The DO at the end of 0466 looks for one line in each of the two lists of closed parts and stops if it is not there once.

## Test it yourself
In the demo as owner: Customize, "Changes on the page", choose "… keep what is asked for on it and not to be had", go live, then add the ready list. Book a thing twice for the same hours: the second is refused. Open the list: one row, with the hours, the customer and the amount. Try again: still one row.
