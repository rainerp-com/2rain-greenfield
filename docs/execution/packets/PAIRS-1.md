# PAIRS-1 — Every two parts of Customize tried together, in both orders: what works, what refuses, and why

Status: BUILT (joined by BATCH-267; its record says what the full CI showed)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51539038018
Branch `packet/PAIRS-1` from `packet/BATCH-263`, merged again at 044fefa81. Tests and two documents only: no product code, migration, permission, grant, change kind, reader rung or dependency. No refusal is weakened. Critical by path: none. `.github/workflows/ci.yml` changes only as `regen-shared` writes it.

## Start
- **Exists:** `block-pairs.ts` answers 253 pairs of blocks by hand; each packet tests its own connection.
- **Missing:** the options of a block, the order in which an owner adds two, and a run instead of a reading.
- **Slice:** [the list](PAIRS-1-list.md), its data, and tests that keep it true.

## What it found
1. 139 parts, 9,591 pairs, 19,182 orders: 18,380 work, 270 are refused in a clear sentence, 290 without one, 242 do not exist. No crash.
2. 101 orders are refused although the other way round works. The worst: **lines that take stock first, stages afterwards, never** (`lineStock.reopenMoves`).
3. Four causes make 231 of the 290 unclear refusals; twelve missing connections are listed, each with two trades and the file that refuses.
4. **Silent, with money:** a second action into the stage that posts, posts nothing, and the approver is not told. Shown on PostgreSQL, not fixed here.
5. 42 pairs of actions on money, stock and bookings, pressed on one order on PostgreSQL: to the cent and the piece what the two add alone, and nothing left after undo.

## Claims
1. A pair that worked and stops working fails a test that names the two (`part-pairs-1..6`), in both orders where the order matters.
2. A change kind that is no part, a new part without its answers, and a refusal that says something else each fail `part-pairs.test.ts`.
3. Two actions pressed on one order do to the books, the stock and the bookings exactly what each does alone.

## How it is done
- **Parts** (`part-pairs-parts.ts`): one for each kind and each option that changes what happens, drafted by the form's own function. Eight kinds are none, with the reason (`NO_PART`); one of them, matching a supplier bill with order and delivery, is a real gap of this run.
- **A pair** (`part-pairs-run.ts`): what the first needs, the first, what the second still needs, the second; applied as Save does, then compiled.
- **The ratchet** (`part-pairs.json`): 79 designs of up to 44 parts, each compiled once, hold most orders; 271 orders are tried alone. Where both orders give the same application one stands for both; the 1,017 pairs that differ are listed and tried in both.
- **The PostgreSQL run:** ten actions make 45 pairs; 42 drawn by weight (money 3, stock 3, booking 2, record 1), seed 264, which also says who comes first.
- **A new part:** add it, then `node --import tsx test/helpers/part-pairs-generate.ts`; it answers only what is open and takes no answer away.

## Controls (`test/evidence/PAIRS-1.expected-red.json`), both red and restored here
- `pairs-lost-connection-named` -> claim 1. `pairs-hours-billed-twice-over` -> claim 3 (exactly the nine pairs with clocked hours).

## Gates (Node 22.22.2, PostgreSQL 16, on the merged base)
- `part-pairs` 106/0; `part-pairs-1..6` 60, 58, 58, 58, 58, 58, none failed; about 2 min 10 s each with three at a time.
- PostgreSQL: `part-pairs` 43/0 in four runs, three of them on the merged base, database 157 MB; `part-pairs-order` 5/0.
- Typecheck, eslint and prettier on the touched files, `regen-shared --check`: clean. `block-pairs` and `expected-red-live-target`: green.
- **Red, for the integrator:** `test-reachability` 24/1, "one bounded download". Every PostgreSQL shard is full, so the two files open shard 302, and the evidence downloads ending in 2 then hold 33 (at most 32). Tried here and put back: `pack-postgres-shards --repack`, then `regen-shared --accept-removals`, gives 299 shards and 25/0. It moves 689 files, so it is the integrator's to do.
- Red before this packet too: `repository-hygiene` 12/1, "matrix lock and legacy-process waits"; the same on the untouched 044fefa81.

## Not verified
- Full CI. Pages in a browser: "form" means the drafting function the form calls, not a click.
- Orders inside a design were not each compiled alone. Of 1,686 tried again alone, 3 differed (0.2 %), all because the design already had what the pair lacked; they and 31 of the one kind that was foreseeable are corrected. A few such orders may remain among the 18,380.
- "One press through both" is two presses on one order, but for `repair`, where one press starts the job and sends the unit off. Lists of steps that post in one press have their own tests (STEPS-2).
- Two parts on one design only; three that fail together would show only where a design holds them.
- Whether each silent difference in columns matters to anybody.

## Decisions
- A refusal by the form counts even where Save would take the change; 29 of those 34 were then compiled as Save would, and the compiler refused all 29.
- The standing gap is pinned as it is: whoever closes it turns that test around.
- The list judges only sentences and connections; tax, access and the variance account stay the owner's.

## Test it yourself
1. Read `PAIRS-1-list.md`, section 1: twelve things an owner cannot connect today, most useful first.
2. In a test company: make Orders with lines, let the lines take stock, then add stages. It is refused with `lineStock.reopenMoves`. Do it the other way round: it works.
3. `node --import tsx --test test/unit/part-pairs.test.ts`: 106 pass in about a minute.
