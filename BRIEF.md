# LOST-UNIT-1A: "Report lost" (trial; given in the lane's own prompt, never published)
You are one of two builders of the same feature. Work only on packet/LOST-UNIT-1A, from the base commit named in your prompt. Fetch ONLY origin/packet/LOST-UNIT-1A, origin/claude/review-LOST-UNIT-1A and origin/claude/lane-briefs. Do not look for, fetch or read the other builder's branch, review or pull request, and do not merge any other branch. Worked examples exist that you are not given: do not look for them; build from the rules.

## The owner's rules, word for word
Today a lost unit whose hand-over moved stock needs a false Return.
1. A person presses "Report lost" on a hire that is out, enters the date, and reads all figures before saying yes. All of it happens, or none of it.
2. The hire ends on that date. Rent is billed up to that date, never twice.
3. The unit leaves stock at its book cost, shows as Lost, and cannot be booked or handed out.
4. The customer is billed the replacement price on the unit's record. If that is empty, refuse and say what to fill in.
5. Later bookings of that unit are named before the yes and stay visible as needing another unit. Never drop them silently.
6. Undo puts everything back. If something later relies on it (a payment, a credit), refuse and name it.
7. Use existing accounts and the existing tax setting of invoice lines. No new ledger role, permission or tax rule. If one is needed, stop and ask the owner.
No tenant scripts and no industry-specific code.

## Settled questions (the same for both builders)
1. The loss date itself is charged: a started day is a day, as with a Return today.
2. The invoice is ISSUED in the same press, not left as a draft. One invoice: the rent and the replacement price each on their own line, dated the day of the press.
3. The unit's book cost goes from Inventory to Cost of sales, as every costed stock exit does today. The replacement price goes to the income account the hire's rent lines use, with the tax code of those rent lines, through the existing setting.
4. **Dates.** The hire ends, and rent stops, on the loss date, also when it lies weeks back. The stock exit and its entry carry the day of the press. A loss date before the hand-over or in the future is refused in words. If the day of the press itself is in a closed period, refuse in words.
5. Rent already billed past the loss date: go on, and before the yes name the invoice and the amount billed too much; a person credits it afterwards. Never net it silently. Rent already on a draft is billed only once in the end, whether the draft stays or is taken over.
6. Undo: the invoice void with its number used, opposite entries dated the day of the undo, the unit back at exactly the cost it left at, the hire out again. Later bookings changed meanwhile stay as people left them. Who may report a loss may undo it, within the existing date limits.
7. A person who may press but may not see costs: refuse and say who can confirm, because every figure is read before the yes; never tell them the cost. A later booking this person may not see: say that there is one, with its dates.
8. A later booking keeps its unit, dates and stage, marked as needing another unit.
9. A unit in stock whose cost is not fully known: refuse and say what is missing. A replacement price of 0.00 is a price; only an empty one is refused.
10. A hand-over that moved no stock: the stock leaves from where it stands. A unit that is not in stock gets no stock entry.
11. A hire priced until the agreed end: rent still stops at the loss. Return and Exchange on the ended hire are refused; void, credit and billing work as today. A deposit held stays, and the page says it is there.
12. **Rights.** The person needs every existing right for what the press does (end the hire, take stock out at cost, issue the invoice). There is no right of its own for "Report lost".
13. One confirmed press may write the two entries (cost, invoice): the base has LEDGER-ENTRIES-1 for that. Use it, do not build another way.
14. A unit that came by an exchange: a loss date before THAT unit went out is refused in words, also when the first unit was out by then.
15. Undo after a person credited rent because of the loss: refuse, and name the credit (rule 6), also when it stands on an earlier invoice; after the undo that rent would be owed again and nobody would bill it.
16. A booking of the unit that starts between the loss date and the day of the press counts as a later booking: it is named and marked too.
17. A company that does not keep its stock in the books: the unit leaves stock, and no ledger entry is made for its cost, as with a stock exit there today. The invoice is made all the same.
18. Undo: the limits are those that voiding the invoice and reversing the stock movement have today, counted from the day of the PRESS, never from the loss date. Beyond them, refuse in words and say which limit.

19. The posting kernel is finished for both lanes: one press with two entries (LEDGER-ENTRIES-1) and one press that takes both back (LEDGER-ENTRIES-2) are in your base. Neither lane changes the kernel. A list of configured steps does not reach the undo door by itself: whoever needs that widens the steps. If the undo can not post both opposite entries (closed month, inactive account), it is refused whole, in words.

## How you build it
One reviewed standard operation in the platform. The owner of a company chooses ONLY: the record type, the field for the unit, the field for the customer, the field for the replacement price, and who may press it. No other choice: no steps, conditions, stages, effects or words to configure. What it does is fixed in reviewed platform code that calls the existing engines, with the smallest possible change to shared code. It is generic: nothing in the code may name an industry; a record type fits when it has what the operation needs, and when it does not, the owner reads what is missing.

## The same for both
- Read first: AGENTS.md; the direction of 23 December at the top of docs/execution/current-plan.md; docs/architecture/posting-kernel-guarantees.md; ADR-0094 point 9 (an existing line first, then its header); the records HAS-NOW-1, UNIT-EXCHANGE-1, RATE-START-1, FREIGHT-COST-1, BILL-LINES-STAGE-1, STEPS-1 and STEPS-2 in docs/execution/packets; FIX-252.md on claude/lane-briefs for the working rules (PostgreSQL in the sandbox, gates, controls).
- Call the engines, do not copy them. No engine rule, rounding, tax or account is changed. One transaction; the same request twice does it once; every figure read is checked again under the locks.
- Red first: write the failing test before the code. Expected-red controls for every claim about money, stock and rights. At least one journey in a real browser: hire out, Report lost, invoice, undo.
- A new Customize refusal applies only to the change being saved, never to recorded live designs.
- If a rule cannot be met without a new account, right or tax rule: stop, write it at the top of your record, push, and end.
- Numbers: migrations, readers and shards after the base's highest; run pack-postgres-shards, then regen-shared, after a new PostgreSQL file.
- Record docs/execution/packets/LOST-UNIT-1A.md (80 lines at most): what was built, what is not verified, and every place where shared code was changed and why.
- Push the code alone first as `fix(LOST-UNIT-1A): code final`; the review starts there. At most 3 review rounds. Gates and controls after that.

## Your base, the same for both builders
The base commit is 28e63b0b0 on main (batches 251 to 268). It holds LEDGER-ENTRIES-1 and -2, EVERY-LINKED-1, HIRE-CORRECT-1 and PRICE-KIND-1; read their records and call them. Neither builder uses company rules (COMPANY-RULES-1). Show the refusal of an undo with `mirrorRefusalSentence`. A put-back is dated at the press. For a complete undo copy the shape of `test/helpers/mirror-undo-world.ts`, and follow the header of `entry-plan.ts`. A charge that "Collect" billed cannot leave its billed stages or be archived while its invoice is issued, so an undo voids the invoice first. Everything new stays closed in the real sign-in. Public repository: invented numbers only.
Setup: PostgreSQL, Node 22.22.2 and the project's own locked packages may be installed inside this temporary machine, nothing else. Push after every piece; never force, never main, no PR. Wait for test results in the foreground.
