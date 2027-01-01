Verdict: REVISE
a433a4578eb43f942b8ff4efed28501bc5ea192a

# STANDING-YES-1, slice 4, second read: who may do what, and what is signed

By git only; nothing was run. Asked: musts 2, 3, 4 and 7 of ffb8779bf6, what ends a yes, what a person without the right learns, the new functions and their rights, companies apart. The money half is READ-STANDING-YES-1-MONEY. One must is left, one line of SQL. I found no new way to book or pay without a live use of a signed yes.

## Must

**1. A yes to pay still goes on when a rule on the payment itself is taken off (must 2, its second half).**
`db/migrations/0514_standing_yes_books.sql`, the exchanges in `standing_act_parts`.

- A company's ordinary check on a record ("Amount is at most 1,000.00", made in Customize) is a row of `formulaRules`, bound to the create and update operations of its type (`validation-draft.ts:485`). `formula-validation-bindings.ts` lets it be bound to nothing else but an ordinary move, and the issue of a payment is none. So such a rule stands at the payment's creation, and there it is asked when a payment is made.
- The cure puts the payment's issue operation and its move among the ids that are searched for. The create operation is not among them. Its own row is in the contract (part `issue`), the rules that name it are not. They are not found by the type either: how `made` leaves out `formulaRules`.
- Case: payments have that check. An owner signs paying up to 5,000.00 each. The form does not name the check. A bill of 4,000.00 waits, as it should. Somebody takes the check off in Customize. The contract is the same, so the yes stays, and the next bill of 4,000.00 is paid and nobody reads it. This is the case of the first read, with a check in the place of an approval. The record says that "a rule that is added, changed or taken away ends the yes"; for this kind it does not.
- Cure: one more row source in `standing_act_parts`, for paying only: part `formulaRules`, how `act`, each row of `formulaRules` whose `boundOperationIds` holds the payment's `create`. `standing_act_never` lets that part through already, and the form then says "a rule of yours asks it".
- Judge test: such a check on the payment, added, changed and taken off: each ends the yes; with it the act can still be signed.

## Cured, looked at in the code

- **Must 2, the rest.** The payment's issue move is the move of the act. An approval on it refuses the signature from any amount; one that came, was raised or was taken off ends the yes, and so does a warning that stands on that move. What the issue asks, and anything unusual on its create or issue operation, refuses it.
- **Must 3.** The settled stage of the document and of its payment is "into", the open and partly settled ones are "out". A workflow and an outside page there are told and end the yes. Tested for both types, and a workflow at the void stage changes nothing.
- **Must 4.** Only listed roles pass, over `defaultRoleId` and all of `allowedRoleIds`; no role at all, or a new one, is refused. An account chosen on a line cannot go round it: 0395 refuses an account whose kind is not an allowed role.
- **Must 7.** Said on the page of either yes, as soon as the other is written down and before it is signed. The other yeses now name program and act.
- **Must 6, as far as it is about rights.** An engine that gives no version waits; nothing passes by leaving it out.

## Checked and found right

- **Functions.** From the migration to the record: seven inner functions, all taken from PUBLIC and given to nobody; two `*_attest_approval` with one argument more, for the login that writes confirmations alone. Three columns. Exchanged functions keep the rights they had. The record says the same.
- **Companies apart.** An entry of another company is refused under its own name. `standing_pays_its_own`, the list of other yeses and `standing_yes_told` are tied to tenant and environment, the first two to the company as well.
- **The history of a payment** is told by the keys of this one use, so a later void by a person is not told as the program's.
- **Who is not allowed** learns no figure and no sentence of the company through the program: the list says "a warning" or "the act itself refused". The company's own sentence is read only by who presses the button, and that asks the three rights first.
- **RULE ZERO.** No type, page or trade by name.

## Shoulds

1. The record says that the controls `sy1-a-refund-is-no-bill`, `sy1-what-starts-when-it-is-paid` and `sy1-what-was-taken-is-what-is-done` were not seen red; `expected-red-live-target.test.ts` says of the first two "and run red". Run them, or change the words.
2. The same gap as in the must stands since slice 2 for a button that makes a record: a check on what it makes is not part of what is signed. Not asked here; say it in the record, or cure both in one place.

## For the owner

Nothing to add to the list of slice 4: no new right, no new login, no new table, and all of it stays shut.
