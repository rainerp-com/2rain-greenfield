# ASKED-SHORT-1: asked for and not to be had

Status: BUILT
CI tier: pull request

Base: `packet/BATCH-296` at b20d36da9. Critical: a migration, rights, bookings, stock. **Not read by anybody yet: it needs one read before it is joined.**

**A company turns it on** in Customize under "Changes on the page", for a type that books something or takes stock for its lines: for whom (a link) and what it would have been worth (an amount). **It sees then** a ready list "Asked for and not to be had". **Without it** nothing is kept, and no page, date or bill changes. A dance school: 14 asks for a room on Tuesdays in May, 1,120.00 not earned.

**RULE ZERO. Which blocks make this, and can a company build the same?** One more source of the shared catalogue, for any list, report, notice or workflow. The choice widens a change that exists (`declareChangeHistory`), for the assistant's first call has no room for a new kind. An engine that refuses says what was short and knows nobody who listens (`packages/runtime/src/asked-short.ts`); the keeper knows no engine. No code names a trade or type.

## For the owner: everything new, checked against the picture of the database
| What | In plain words |
|---|---|
| Table `platform.asked_short` (0447) | One row for each ask: what, where, for which hours, how many asked and short, for whom, its worth, who asked and how often. No login reads or writes it; nothing in it can be deleted. |
| `platform.asked_short_keep` | Keeps one ask of the person signed in. It checks the company's choice, the person's right to that record, that the same ask is not there, and the most for a day. For the pages' login. |
| `north_star_internal.asked_short_rows` | Tells the asks of the last 400 days on records this person may read. For the login that reads lists. |
| Inside only: `asked_short_open`, `asked_short_stays` | Which types this person may read; the guard against deleting. |
| Said anew by one line each | `staff_member_closed_part`, `staff_part_waits`: from the text that stands. |
| New logins, roles, rights, clocks | None. |

**Stays closed in the real sign-in,** alone and in a set, in the program and in the database: this choice (`of: askedShort`).

## What it does
- **Kept although the press is undone.** Once the refusal is on its way, an ask is written on a connection of its own, one after the other, two seconds at most each, fifty waiting at most. The person never waits. If it fails, that is noted in the server's log and the ask is lost.
- **What counts as an ask:** holding a thing or some of a kind, more or other hours for what is booked, a stage that holds stock, and goods a slip takes (asked for by the job, not the slip). Also what the page says before the yes ("confirming this one will be refused"), for most people stop there.
- **The same ask counts once:** same person, customer (or record, where none is known), thing, place and hours within 24 hours. The most that was asked for stands.
- **Nobody fills it:** 60 rows a person and 2,000 a company in 24 hours; the last row says that more was asked for.
- **Worth** is the amount on the record as it stood, for the part that was short: 2 short of 5 is two fifths. Not counted or no amount: empty, never 0.00. It is read whoever asks, and told only to who may see that field.

## Rulings I made
A day is 24 hours from the first ask. An ask that is met later stays. Names of things and customers are told to who may see such names.

## Checks
- **PostgreSQL, on this code:** `asked-short` 10, `-kinds` 4, `-stock` 3, `-rights` 7, `-clicks` 1 (Chromium, a phone too), all green. Neighbours green: application-grants, closed-parts-in-sets, engine-grants-explicit, trust-substrate, migrations, staff-open-sets, staff-open-kinds, kind-count, kind-count-doors, line-stock-hold, line-stock-sets-shelf, booking-serving, booking-edges-hold, waiting-stock-booked.
- **Controls:** 6, each red for its own reason and restored.
- **Both type projects** (postgres with 6 GB, 5 were too few here), lint, format, `regen-shared --check`, `check-expected-red.sh`: clean. The 213 unit and architecture files that name something touched here, without the ten long files of pairs (`part-pairs-1` to `-10`): green but those below.
- **Speed:** a refused press 108 ms before the choice, 91 ms with it, 91 ms with 50,000 rows stored (no difference beyond chance). The list over 50,000 asks: 1.8 s.
- **Language coverage**, after the last decision was added: preflight 11, build-mode 7, the three `language-co*` unit files 34, all green.
- **Red on the base too, not mine:** `standing-authority` (two; tables of batch 296), `expected-red-live-target` (one), `linked-step` "holds no design", `report-two` "keeps its bytes". `repository-hygiene` "matrix lock" needs a real Docker.
- **Not tested:** the real sign-in (it is closed there); a workflow that runs over the source (only that it may read it). `check-records.sh` cannot run in this shallow checkout. Node 22.24.0, not 22.22.2.

## The note of 30 December ("you are a member now")
Read, with the board. My order says to push to this branch alone, so nothing was written on the board, nobody was recruited, not even for the read, and no further piece was taken.

## Known limits
- **A price by time is not taken as the worth**, only an amount on the record. The smallest general addition: let "Price of the time" say its price for given hours and which rights it rests on.
- A set of several things refused as a whole is not kept, nor what is reserved for the built-in sales order (it cannot be chosen), nor stock refused because a booking keeps it, a press of a workflow, or an ask by a customer outside. With "say so and book all the same" the booking is made, so nothing is kept.
- Hours moved by five minutes are another ask. More of what is booked says how many were asked for, not how many were short.
- A server that stops at that moment loses the asks that wait.

## For the joiner
Provisional: migration 0447, reader 324, suites 910 to 914. The digests `schema` and `words` of `company-rule-pins.json` moved, for the change says more; whoever joins two such changes takes them again. The DO at the end of 0447 looks for one line in each of the two lists of closed parts and stops if it is not there once.

## Test it yourself
In the demo as owner: Customize, "Changes on the page", choose "… keep what is asked for on it and not to be had", go live, then add the ready list. Book a thing twice for the same hours: the second is refused. Open the list: one row, with the hours, the customer and the amount. Try again: still one row.
