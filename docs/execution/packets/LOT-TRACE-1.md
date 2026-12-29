# LOT-TRACE-1 — Follow a number through what was made of it, and stop it wherever it lies

Status: BUILT
CI tier: pull request
Branch `packet/LOT-TRACE-1` from `packet/BATCH-286` d13877511. Critical: stock, rights, company separation. Migration 0403 here, because the stream has no gap (the brief gives 0455); whoever joins it renumbers. Design read: REVISE, seven cures, all built, each with its test.
**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The List over a source of `engine-sources.ts`, buttons of `step-catalog.ts`, ticks of `role-choices.ts`. Yes: it makes the lists, words them, puts the buttons on its own pages and takes all of it off, by hand or through the assistant. No engine names a page, type or trade; no page is made by hand.

## FOR THE OWNER: two rights and seven database functions, all new, all off
**Two rights a company ticks on a role, each apart, off for everybody, also for Admin and the owner's own role:** "May hold stock" and "May release held stock", in one company. Who may hold may also move held goods inside the company, to where they stay held. For an assistant, a robot or an automation nothing is said here: what the company allows them in general holds, and each press still needs the yes it needs today.

| Function | Login | Does | What it asks inside |
|---|---|---|---|
| `platform.stock_hold_may(companies)` | runtime | says which of the two this person may do, by company | the person's two ticks |
| `platform.stock_hold_set(...)` | runtime | holds lots, numbers or a place of one company, with a reason | the part is open, the tick to hold |
| `platform.stock_hold_release(...)` | runtime | lets go of named holds of one company, with a reason | the tick to release |
| `platform.stock_hold_form_did(form)` | runtime | says what a form did when its answer was lost | only this person's own form |
| `north_star_internal.stock_holds_of(company, ended)` | module | gives the holds of one company | tenant and company of the request |
| `north_star_internal.stock_hold_check(...)` | module | refuses a posting that takes held stock | the same, and the tick where goods are moved |
| `north_star_internal.stock_trace_facts(...)` | module | says for which record a movement took goods, what was finished on it, and whether it went to another own company | the same |

Two tables without any grant, rows only added: `platform.stock_holds`, `platform.stock_hold_releases`. The part `stockHold` opens it. The tick to release may be given while anything is held, also when the part is closed again. Each tick counts in the company of the role; a role given for all companies counts in all of them. The reason is read by everybody who tries to take the goods: do not write a customer's name in it; the page where it is typed says so.
**Until the part is open, somebody has the tick and has pressed, goods in a place marked as quarantine still leave, as today.** The page of the place and the review say so now.

## The trace: "Follow a number"
A list. Somebody types a number and reads both ways at once: what it was taken for, what was finished on that record, who got it; what went into it and who delivered it; with quantity, day and paper. Booked units lead to the record they were booked for. A number on two items is followed for each by itself. Goods without a number read "Not followed by number".
- Nobody records which lot went into which piece: every lot taken for a record counts as in all that was finished on it. Finished before the lot was taken, or only came in for the same record: the row says exactly that.
- Whoever had some and gave it back is a row too: how much they had, how much came back, on which day last. Who gave all of it back stands after the others of that step; so does a part that was put back whole, which is not followed or held with what was made. The sentence above the rows counts them. Stock cannot tell a return from an undone slip: both read "came back".
- A hand-over whose time was put right is told once, at the right time.
- At most 12 steps, 2,000 rows and 40,000 movements; it reads on in portions until one is full. Above the list, in its file and to the assistant: that it is not all, how many ways end, how many records are hidden. Such a trace cannot be held as the whole.

## The hold
A lot or number of one item wherever it lies, also before it arrives, or a place with the places in it. Every posting asks in its own transaction (`refuseHeldStock`, called once for every kind): ship, use, finish and its undo, move, count, adjust, hand over, another company, reserve, back to the supplier (a hold may allow that one). Postings share a lock of the company, a hold takes it alone and waits two seconds at most. "Everything found" is worked out anew from the one number, and compared again behind the lock. Released with a reason; "Held stock" keeps both, and says who still counts on it.

## Every figure of free stock, and how it learns of a hold
| Figure | How |
|---|---|
| Stock by item: Usable, Available; the buying list: Projected, Suggested; the plan for made parts (it reads the buying list); an order that is short, on its list | `unheldBalanceSql`, `reservedElsewhereSql`: one place in the list engine for all. A held number is off the stock whole, and what is reserved of it off the reservations. Asked only where something is held; else the statement is the one it was |
| Order: Free stock now; an item's stock by place; the review of a posting by hand | `fulfillment-read-model.ts`, by `heldOffFree` |
| Reserving, holding for a line, waiting lines, lines that move, what a line can get | `freeAt` and `freeAtIdentities`, by `heldOffFree` |
| "What is free at each place now" | `freeAtIdentities`, with a column "On hold" ("Held" there has always meant reserved) |
| Numbers offered in a form | left out; asked for by name, said to be held |
| On hand, value, stock at a day | all that is there: a hold changes neither |
An order, or any record of a company, whose reserved lot is held says so on its page and list: "6 of 10 kept for it are on hold" (`heldFor`). "What to take" says "on hold".
Held stock covers no reservation: a posting that would leave one short is refused, the reserved goods themselves pass.

## Limits
- The page "Hold" asks for the item and the number by hand; it offers no list of the numbers there.
- Holding part of a lot; a hold that ends by itself; a message to the outside.
- Goods that went to another company of yours are followed there, on that company's own list; the row and the review of a hold say that they did.
- A booked unit that is not stock has no place in stock: the review of a place says that it can still be handed over.
- A hold waits up to two seconds twice: for a change of rights under way, and for a posting.
- A reservation that names no number is not said to be on hold, unless its place is held.
- A record reached first by goods that only came in for it keeps "not recorded" when it is reached again (counted among the ways that end).
- The hand-over time of a held unit is not put right until it is released.
- The hand-made page "Where did this number go" stays as it was (debt).

## Test it yourself
1. Open the part, give a role "May hold stock" and another one "May release held stock".
2. Customize, Lists, "Follow a number" and "Held stock": draft both, publish. Put the button "Hold" on the item's page.
3. Buy a lot, use it on three jobs, finish a number on each, sell them to two customers.
4. Type the lot in "Follow a number": three jobs, three numbers, both customers. Type one of the numbers: the lot and its supplier.
5. Press "Hold" on the first row, "everything found". Try to ship, use, count off or send back any of them: refused, with the reason.
6. Release on "Held stock" with a reason. It leaves again; the list shows both reasons.

## Measured (this sandbox, 100,000 movements of one item)
A trace of 1,900 rows 1.0 s, "hold everything found" of it reviewed in 2.0 s. Since the cures: 300 jobs of 14 parts 0.4 s; the longest trace, 40,000 movements, 1.1 s (8 s before it read the day each movement keeps, too near the time a list may take). With 10,000 holds: the question a posting asks 3 ms, one more hold 14 ms, "Held stock" 0.1 s, "Stock by item" 2.1 s (0.2 s without a hold), the buying list 0.6 s (0.2 s). Found so and cured: the stock lists took 60 to 85 s, also where nothing is held.

## The code read (REVISE at 0a76e755b, 29 December), each cure with its test
1. A long trace: 300 jobs of 14 parts found whole, a lot carried 4,500 times as well; past 40,000 movements it says so and "everything found" is refused (`-edges`).
2. X 6 held with 4 reserved, Y 4: usable 4; what is suggested counts every open order (`-figures`, 22 with a second order for 2).
3. Who gave all, or some, of it back is a row, and a part put back (`stock-trace-hold`, `-ways`).
4. "Also came in", "maybe" both ways (`-edges`); a trace that changes before the yes, and while the press waits behind an open posting (`stock-trace-hold`).
Small ones: an order says what of it is on hold (`-figures`); corrected time (`-numbers`); own company (`-companies`); no way round a stricter hold on a place (`-ways`); "on hold" in "What to take"; "and maybe others" past 5,000 reservations.

## Proof
`stock-trace-hold` (both ends, print and file, hidden names, no right to see stock), `stock-hold-ways` (every way out by hand, two sessions at once, the busy lock, shortfall), `stock-hold-units` and `-numbers` (booked units, exchange, corrected time, who counts on it), `-edges` (undone finish, too long, recall before the goods, closed part), `-figures` (all pages say the same), `-companies`, `merge-returns`, unit `stock-hold-customize` (set up, changed, taken off, the assistant's draft). Twelve controls in `test/evidence/LOT-TRACE-1.expected-red.json`, each run red. 25 older controls point at 0403 now, where the functions they mutate live; two of them were run again.
An answer that could not have been offered (item, place) is refused; found by `step-buttons`, cured, with its test. `company-rule-pins.json`: four digests of what Customize offers are new, compared with the base: only additions, two sentences of the trace's explanation apart; IDs a draft makes new each time are left out of that digest.
**For the join:** `-edges` takes about 60 s more than its estimate says; its estimate and the CI split were left as they are. `tsc` over the PostgreSQL tests names two lines of `workflow-record-created-approval.test.ts`, as it did before this work.
Red in this sandbox with and without the cures: seven tests of `dependency-boundaries`, `test-lock-observability` and `test-reachability` (matrix lock and lease, Docker, `test:unit:core:5` with a container in a shared lease, the gap in the PostgreSQL shard numbers): for the join to look at.
**Not checked:** the full run (GitHub's); a whole posting with 10,000 holds (only its question); clicks in a browser; four container tests of `repository-hygiene` and `dependency-boundaries`, which need Docker; the test `preflight`, stopped after six minutes.
