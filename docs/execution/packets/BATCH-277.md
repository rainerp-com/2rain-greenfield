# BATCH-277 — accepted pieces joined, and their crossings with batch 276

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/52060747394
Branch `packet/BATCH-277` from `packet/BATCH-276` `396cceaa4`. Integrator lane: no new feature.

## Pieces
| Piece | Joined | Migration, reader | For the owner |
|---|---|---|---|
| BILL-PRICE-1 | `a6fa8e7ed` | 0348, operation 256 | A supplier's bill may say another price than the goods came in at. The difference goes to the goods still here and to the jobs that used the rest, and voiding the bill takes it back to the cent. |
| PAPER-NAMES-1 | `d8a4cc401` | 0349, page 257 | A printed paper can show the name, address or number of a linked record. Who may not see that record is told which place stays empty, and never the name. |
| STARTER-2 | `3a49edf79` | none | The ready-made company can take fifteen more steps, such as holding stock, credit limits, returns and papers. Each is an ordinary change with its own review, and nothing is added by itself. |
| PRICE-LIST-ANY-1 | `6f22f211a` | 0350, operation 258 | The price of a line can come from a price list, by customer, quantity, unit, day and currency, and the line says which row it took. Two equal prices are refused in words instead of guessed. |
| PICK-LIST-1 | `1e29cfc5b` | 0351 | The list of what to fetch now also names booked units, each with its place and the hire it is for. A lost or hidden unit is said in words, and nobody is sent to fetch it. |
| LINK-START-1 | `086ecf678` | none, operation 259 | Choosing a customer or an item can fill in other links and fields, also from two or three places in turn. What a person typed stays, and the page says why a value stayed. |
| KIND-COUNT-1 | `7c05e6706` | 0352, operation 260 | A line can ask for some of a kind, such as two small pumps, without saying which. The company sees how many are free on those days, and picks the ones that go at the hand-over. |

## Where they meet
1. **The parts closed in the sign-in.** `staff_member_closed_part` is stated in 0348, 0349, 0350 and 0352, each from the text before it, so it only grows; `staff_part_waits` goes from 0347 to 0352 (`byKind`).
2. **`document_sources_held`** (0301) has its last text in 0349: ROLE-CHOICES-1's control `role-choices-paper-asks-every-source` follows it there.
3. **The joined save (PRICE-LIST-ANY-1 with LINK-START-1): joined save ready.** `module-runtime-interpreter.ts`; tests `batch-277-item-fills` and `batch-277-paper-link`.
   - Lines are asked again when the customer or an item changed, by a person or by another link, also when the order itself has no starting rule: 108.00 becomes 102.00. `linkedAt` reads `startedLinks` first.
   - One `fillingWhatMayChange`: a refusal ends all tries; then "Since then"; also for orders where only the lines are priced.
   - Two equal prices are refused before any "stays" branch. A quantity a person changed, with no price for it, refuses too: the old price never stays in silence.
   - Links first, then quantity, unit and day, then the price. `refillRecord` carries `reads`, `rulesRead`, the evidence and `startedLinks`. `v6` is one shape that holds both; reader 258 refuses prices and 259 refuses places on an older server.
4. **An order whose bill is compared (BILL-PRICE-1 with PRICE-LIST-ANY-1)** keeps its price required; without one the save is refused in words. Test `batch-277-supplier-price`.
5. **A lost unit on the pick list (PICK-LIST-1 with LOST-UNIT-2):** "The booked one is lost, choose another". Test `batch-277-lost-list`.
6. **KIND-COUNT-1 with the others** (tests `batch-277-kind-*`):
   - Lost (LOST-UNIT-2): of three, one lost leaves two, as stock and where nothing is stock; the lost one is neither offered nor given (it was: `chooseUnit` and the live answer in 0352 ask now); taken back, three. All asked for first and then one lost: the short hire is named.
   - Kept at (MOVE-IN-BOOKS-1): a transfer is refused under "stop" and says why; a machine given to another shop leaves the short hire named.
   - Exchange (EXCHANGE-ASKS-1): one of the kind nobody asked for; the last one asked for is refused or told, as the company chose.
   - Pick list (PICK-LIST-1): "2 of Small, not chosen yet", then each by name; goods of an item say "some are asked for by kind, so Take may be refused", of the company's own asking alone (join review B1, cured: `booking_stock_shown`, and the figure in the refusal).
7. **The order of locks** of a sale, a shipment, a bill and a write-off: request and stock keys; charges (coverage); the diaries of booked things, up to their kind; bill, order and arrival rows; items, ascending; clearing rows; the company's books; and at commit, for goods that leave, the things' rows (never waited for) and the kinds' rows (0.7 s at most, below PostgreSQL's 1 s: never longer). A list of steps and the undo of a loss now take the kind with the thing (`lock_record_allocations`, `keysOfTakeBack`). A bill at another price moves no goods and asks no kind; goods sent back to a supplier do.

## The general rule: does a compile check become stricter for something that could be live?
No, for all seven; each new refusal needs a choice that is new with its piece.
- BILL-PRICE-1 (`billPrice`), STARTER-2, PICK-LIST-1 (no design at all): no check of an older design changes. PAPER-NAMES-1: a stored number is refused only through a link (`via`), which is new; an old template that prints one still opens. PRICE-LIST-ANY-1: who sees a price must see its list, and a role may not write a price it cannot see: asked only where a price starts from a list, which is new. A price that starts so may be left empty, before it could not: wider. LINK-START-1: rules in a circle are refused; only a link that starts can close one, and none could before. KIND-COUNT-1: stock may belong to a kind, which was refused altogether: wider. That kind may not hand over by itself: no older design has one.
8. **BILL-PRICE-1's trigger** on `stock_cost_additions` answered before the one that refuses a robot; it is called `with_its_bill_price` now and comes after it (`standing-authority`).

## The crossings the join owed (PostgreSQL, figures by hand)
| Test | Result |
|---|---|
| `batch-277-supplier-price` | ordered at 12.00, billed 13.00: 78.00 on the six left, 4.00 on what went out, the other supplier's 11.50 untouched; 10 to 12 pieces without a price is refused, 9.00 stays |
| `batch-277-item-fills` | the item changes price and words; the customer follows the place, and the lines the customer: 10.00 to 8.50; 12 from the place at 9.00 is 108.00; two equal prices refuse and 96.00 stays; one part refused by a check: all keep 8.50 and say "1.50 more than here" |
| `batch-277-price-words` | "The price is 0.125 …" reaches no role without the price: record, list, search, answer of its own save |
| `batch-277-paper-link` | a paper names the client behind a link that filled itself in; without the right no name, and its place is told |
| `batch-277-kind-list`, `-places`, `-exchange`, `-lost`, `-bare` | 2 asked, none chosen, then P-1 and P-2 by name; a transfer refused with its reason; 3, 2 and 3 free as stock and without stock |
| `batch-277-kind-races` | a loss, and its undo, beside a hand-over and a return of another item of that kind: no deadlock, each done once |
| `batch-277-kind-company` | North asks 1 of a shared kind: South reads nothing and its goods go; South asks 2: said, refused, and the figure is 2; three machines of a lot past its day are free and all three go out |
| `batch-277-starter` | the starter with every step and the new choices opens, saves and goes back |

**A save of 30 lines** (sandbox, busy): another place on an order of 30 lines 481 ms (509 the first time); 31 parts with one refused by the owner's check 722 ms (1,273); one line 52 to 86 ms.

## Migrations, readers, shards
0348 to 0352; operation readers 256, 258, 259 and 260, page reader 257. The schema picture is made on a `C.utf8` cluster, the overload with `released uuid` first. Shards 675 to 732, each new file its own; three jobs of 243 or fewer.

## Controls
The 106 of the seven pieces (in their records), eight of the join's own (`BATCH-277.expected-red.json`; seven run red here and restored, the eighth is the orchestrator's), and the 144 older ones in `BATCH-277-older-controls.md`: 117 only name another file, 27 have another text or test. On GitHub at `0242b9823` 126 of 133 were green; none of the seven survived for want of a protection. Six had an incomplete declaration or a test that never reached the text: corrected at `9109aeddd`, each run red here. The seventh, `starter2-author-only`, had no browser there: cured by the orchestrator.

## Reviews
Joined save: ACCEPT at `f1fd70967`. Join: REVISE at `2dea49ac3`, one point (company separation, above), cured; ACCEPT at `032c01454`. All tests they asked for are in the table. After that, product code changed in these places only: the name of BILL-PRICE-1's trigger; what an unfiltered list is (PAPER-NAMES-1); the icon of the Customize page and a refusal that tells no price (both the orchestrator's).

## Gates on the joined tree
Node 22.22.2. The runs went on while the last cures came in, so each names its tree.
- **`37eb2cf5e`, the head of the pull request (380):** types; eslint and prettier on touched files; `regen-shared --check`; expected-red validate (8,076 entries). The real production build at `b402880d3`; schema picture (352 migrations) at `12dd1f2fb`; boundaries, app and demo release at `4e36494fc`.
- **Unit, 0 failed:** parts 1 to 7 with 855, 876, 1,014, 1,117, 1,008, 1,090 and 988 tests (1 and 2 at `7969a6ea3`, 3 and 4 at `0242b9823`, 5 to 7 at `9c58f0fd9`). Compile-perf 5, compiler 241 (1 skipped), integration 483 (2 skipped), agent 110, `test:contracts` 93, page budget 1. Beside other work `language-conformance-ledger` ran out of memory and three of the 511 walkthroughs out of their 90 s; each file passed alone (24, 56, 58 and 90).
- **Architecture** 460 of 466 at `0242b9823` and at `4e36494fc`; on GitHub all 48 files green, with the schema picture. The six need a real Docker or a user who is not root: "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "matrix pre-lock guard does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition", "matrix lock and legacy-process waits fail busy at their bounded deadline", "the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease".
- **PostgreSQL and browser** (the machine's Chromium 1243; the project names 1228): 76 files, 486 tests, 0 failed, counting the last run of each, from `a634aeaf2` to `37eb2cf5e`: every file the pieces and the join add or change, and six older ones, but for the three below. `line-prices` ran into its own limit of 900 s at `37eb2cf5e` beside other work; alone on the same head it is green (17 tests, 784 s; 670 s earlier). Look at its shard first.
- **For the matrix:** `line-prices-roles` is two files (`line-prices-exact`), for it came near a job's 1,100 s. The starter's journey is four, by the orchestrator. Its approvals take as long on the starter's own tree as here, side by side to the second: the join did not slow them.
- **Not verified here:** `starter-complete-fourth`, `-last` and `-trading` in their new form (the journey ran whole and green at `0242b9823`); the full matrix; the older tests of the 144 older controls beyond those above. **On GitHub:** the first full run (https://github.com/rainerp-com/2rain-greenfield/actions/runs/52045080790, `37eb2cf5e`) had two reds: `proof3-long-run` still asked for the old words of a value a person chose (LINK-START-1 says “Chosen by a person, not …”; the test follows), and one machine did not start its database container. **Debt to replace (RULE ZERO, 27 December):** three hand-made screens: the pick list from chosen kinds of record, what it is made of, “More is asked for than there is”. **The full run is green, together with batch 278: https://github.com/rainerp-com/2rain-greenfield/actions/runs/52060747394 (`7f56ff067`, 778 jobs).**

## Filed
- A company whose hires take only things of their own shop gets no list of the day with goods on it: the read of booked stock names no hire, and the list says that the person may not see all of the stock (0091 with PICK-LIST-1).
- From the reviews: an undone loss on a record that others follow does not take its thing and kind early; a quantity that starts from a field of its own record is worked out after the price; one refused line keeps the old price on all lines of an order, and says so on each.

## Test it yourself
1. Customize, "What a field starts as": the price of an order's line starts from the price lists; an order starts its customer from its site. Save an order with 12 pieces, then change the site: price and amount follow, a typed price stays, and each line says why.
2. Customize, booking roles: "ask for some of a kind", with "stop". Ask for two small pumps on an order, open the pick list of that day: "2 of Small, not chosen yet". Report one lost: the hire that is short is named.
3. Receive ten at 12.00, take four out, and enter the supplier's bill at 13.00: the goods left are worth 6.00 more, the job 4.00; void the bill and both go back.
4. Put "Client · Name" on a paper, print it, and print it again as a person who may not read clients.
