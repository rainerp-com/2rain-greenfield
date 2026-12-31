Verdict: REVISE
f1171c966120ba1baa1951e321744574502096f5

**For the owner.**

1. This is the check that says what in a set-up will not fit, before anybody works with it.
2. It is much better than before. I made 12 new wrong set-ups of small companies: it told 7, was unsure of 1, and gave a hint for 1. One was my mistake: it works.
3. **To 2 of the 12 it still said "nothing found", and the program refuses them.** The machine found 5 more in 1,000 set-ups made by chance.
4. An example: a carpenter. A request needs a yes above 100, and "Order" asks for the amount. Somebody agrees a request without an amount. From then on the amount is closed, so it can never be ordered. The check says: "fill it in there, and press again". That is refused.
5. The causes are few and small. I tried a cure for each in a copy: about 70 lines, and every one was told or hinted at.
6. It also calls 5 of my 12 right set-ups wrong, though they work: 2 by the ruling on empty boxes, 3 by mistake.
7. Nobody sees this check yet, so nobody is harmed. No product file is changed here.

Beside this: `SETUP-CHECK-1-4.designs.ts` and `.run.ts` (`build`, `check`, `press`). U01 to U12 and what I expected were pushed before the check ran on them, V01 to V05 too. U03, U04 and U09 were reshaped before that, because Customize refused them.

## Part 1, the machine (RAN: CHECK-MACHINE-1 at 0a308ebe4, worlds 700001 to 701000)

|                                                            |                                                                            |
| ---------------------------------------------------------- | -------------------------------------------------------------------------- |
| worlds / refused by the compiler / cannot go live / walked | 1,000 / 76 / 11 / 913, 156,642 presses                                     |
| worlds with a type that reads "nothing found"              | 775 (1,664 types; 467 a fault, 237 not known)                              |
| sure false "nothing found"                                 | 3: **2 true**, 1 not                                                       |
| ways pressed, all of the 775 worlds                        | 3,293; **7 refused**                                                       |
| sure false alarms                                          | 3, all true by the ruling (the value is fixed once, or nobody may say yes) |

- **700146, true:** a step writes on a record that is kept as it is (MUST 3). **700070, true, small:** a link cannot be changed while the record it leaves is kept, in whatever stage; the check says so for some stages only. **700347, not true:** a third record helps, and the machine makes two (READ, not pressed).
- **Refused ways:** 700201, 700611, 700752, 700919: a step writes into a box that a formula fills (MUST 4). 700519, 700799: the act can be done, but the way does not say what to fill in. 700112: a step of the way is done "by" nobody.
- "To look at": 81 of "nothing found". The 34 "never" are settled by the ways: 4 true. Of the 47 "stuck" 3 are the same worlds; 44 NOT CHECKED. Of 51 alarms I opened 3 (see SHOULD); 48 NOT CHECKED.

## Part 2, what the machine never makes (READ), and the twelve (RAN)

Never made: a link to its own type, two links to one type, a link in "no other", a copied link, a button for each linked record or line, two stored values compared across a link, box sizes, one act in several stages told apart, two line tables, a yes by the owner; workflows, papers, own code, numbers, starting values, files, shared types, engines. I made none of those after the semicolon, no two line tables and no yes by the owner. Own code without a ring is "not known" (READ).

| wrong designs                   |                                                                                |
| ------------------------------- | ------------------------------------------------------------------------------ |
| told as a fault, 7              | U01, U04, U05, U08, U09, U11; U06 in the same words as its right twin          |
| not known, 1                    | U12, twin too; neither can go live                                             |
| "nothing found", **refused, 2** | **U02, U07**                                                                   |
| "nothing found", other, 2       | U10: a hint tells it, and tells its right twin the same; U03 works, my mistake |

## MUST (U02, U07, V01, V02, V03 and V05 pressed; each cure tried in a copy and taken out)

**1. The size of a number box (U02, V02).** "Load" wants above 1000, the box ends at 999.99; or 0 to 0.01 in two decimals. `allCases` knows the longest text, but not digits and decimals. **Cure:** hand them over like `longest`.
**2. A box that is closed, taken for open (U07, V03).** `#open` looks at stages alone. What a yes went by is stated as `limit` with no values, and is always met; "only lines of their own" is not asked at all. **Cure:** name the values there, and count both as closed.
**3. A step that writes skips what the other record asks (V05, 700146).** `#step` returns at `sets` before `#blocked`. In V05 "Fit" is refused every time. **Cure:** call it there.
**4. A step that writes into a worked-out box (4 worlds).** T18 again, by a formula. **Cure:** `value(...).is === 'worked'` is a fault.
**5. An act that works in one stage and never in another (V01).** `inTime` is content with one stage. The button stands at Under way too, and is refused there each time. **Cure:** a hint for each stage that is reached and where it never goes. **With all five in the copy:** 245 unit tests in six files green; of the machine's finds these are gone and no new one came; over 48 of the 127 designs no fault more or less (RAN; the other 79 NOT CHECKED).

## SHOULD

- **A "perhaps" is lost (V04).** "Not known" is told only where `!stages.size`: one hint about Archive hides it. The type then reads "nothing found" past the bound of 3 links. I ran the check on V04 and did not press it. The bound of states always ends in "not known" (READ).
- **False faults, pressed and they work.** U03 right: `#settle` asks the check of a save again after a move, with the linked record already moved. U01 right: another running contract is taken to run for ever. U08 right: a button for each linked record makes nothing in the walk. 700033, 700271, 700562: an action presses its own button, which copies a box that may stay empty; "on no way it can ever be done", and it can.
- **The hint "fill it in there, and press again"** is untrue in U07 (`onTheSpot`).

## Only Archive is left: is it told clearly enough?

No. In 48 designs there are 123 hints each, and 8 of all 5,890 are this one (RAN). The words are good, but a hint has no kind, so a page cannot put it first. I would give `Hint` a kind and show these beside the faults. No must.

**The size:** I saw nothing that can go. **The product as it is today:** nothing in it reads the check (READ). **NOT CHECKED:** the full suite, both type checks, `test/architecture`, the record's own figures.
