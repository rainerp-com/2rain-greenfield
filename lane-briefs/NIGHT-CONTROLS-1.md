YOUR ID: NIGHT-CONTROLS-1  (five controls of the night that are red; tests and evidence, code only if a control shows a real gap)

Branch from origin/packet/BATCH-289 de8ad33ed9. Read AGENTS.md on controls and test/evidence. No screen changes, so RULE ZERO asks nothing here.

The night run on main b4d5630f7b was red in five controls. A control breaks the program on purpose and expects the tests it names to go red:
1. `bill-price-order-not-held`: the lock is taken away and "two bills for the same goods: one of them" (bill-price-races.test.ts) STAYS GREEN. This is the serious one. Find out why: a second lock now holds it (then say which, and let the control take away what really holds), or the test no longer makes the race (then mend the test), or two bills for the same goods can both be posted (then it is a fault: cure it in the program and say so first in the record).
2. `batch-263-undo-asked-of-every-record`: the page budget (SPEED-1, frozen design) goes red for another reason than the declared one.
3. `cb1-finished-goods-twice`: when-paid-cases.test.ts "hours that wait, goods made of them, and a piece kept as own equipment count once" goes red too and is not declared.
4. `own-names-namer-asks-the-type-alone`: own-names.test.ts "BATCH-287: a record of a type all companies share is named only to who may open its page" goes red too and is not declared.
5. `fa-reversed-source`: "a manual purchase reversed by a scheduled reversal cannot be registered" goes red for another reason than the declared one.

For each: read why before you change a declaration; a new reason is only written down when it is the same protection that broke. Run each control red and restored in your machine (scripts/check-expected-red.sh). Then look with one search whether other controls name the same tests and share the cause; mend those only.

End with CODE FINAL NIGHT-CONTROLS-1 and one line per control in the record: what it protects, why it was red, what changed. Open no pull request.
