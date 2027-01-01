# BILL-AGAIN-COMPANY-1: "Bill it again" frees only its own bill

Status: BUILT, independent read ACCEPT at 0a017f73d7
CI tier: pull request

## For the owner

You void a bill and say its work is not to be billed again. Later you press
"Bill it again". Until now that freed every line with the ID of that bill,
so the lines of a bill with the same ID at your other company could be billed
a second time. Now only the lines of this very bill are freed.

The other way round is closed too: what you leave unbilled in one company is
no longer read as left unbilled in the other.

**RULE ZERO.** Which blocks make this? The void and its way back, which every
type of bill a company declares already has. This corrects which lines they
touch. It adds no block, page, button, right or record type and names none.

## Decisions

- Migration 0548 writes three functions of 0323 again. Their signatures,
  grants and order of locks stay. There is no new function or right.
- `open_item_note_void` keeps the company of the one live bill that was
  voided. Before, a removed bill with that ID in another company could be
  the one it read, and the void was then kept for the wrong company.
- `open_item_bill_again` takes the company from the void, locks the bill in
  that company and frees only lines of that company and ID. It asks
  `open_item_paper_lines` (0544) which of them stand on a paper of this type,
  as the void does. That one can refuse with `openItem.lineSourceChanged`.
- `open_item_lines_let_go` counts a line as not to be billed again only
  through a void of the line's own company.
- The press itself refuses when two companies hold a live paper with the ID,
  as a void already does. Otherwise the checks could run for one company and
  the lines be freed in the other. Marking a paper as sent and sending it by
  e-mail use the same press, so they refuse then too.
- The program takes the turn of the customer in the bill's company.
- A live line of another type with the same ID in the same company stops the
  press: "The lines on this bill could not be matched." Nothing is freed.

## Known and left open

- `open_item_lines_let_go` cannot tell two types with one ID in one company
  apart, because the stored line does not hold its type. The charged line of
  the other type then reads as left unbilled. A credit on it could be refused
  or come out too low. Goods on it that came back without a credit and went
  out again could be billed once more. This is older than 0548, which closes
  it between companies. The deposit check asks for the type itself.
- Marking a paper as sent and sending it by e-mail are guarded when the press
  is prepared. Their own functions (0243, 0284) still find the paper by its ID
  alone. A removed paper of another company could make them refuse.
- "Bill it again" does not compare the company it was checked for with the
  company of the void. They differ only if our bill is removed and put back
  between the two while another company holds a live one.
- A void that was already kept for the wrong company is not put right.
  "Bill it again" then answers that the bill is missing.
- A void is stored once per type and ID. Two companies cannot both record a
  void for the same type and ID. The second is refused.

## Evidence

- `test/postgres/money-asks-void.test.ts` gives another company a bill with
  the same ID, first removed and then live, and copies the supplied line to
  that company and to another type. The press refuses while the other type's
  line or the other live bill stands there. Then it frees its own line alone.
- `bill-again-own-company` frees by the ID alone, as before.
- `let-go-own-company` reads a void of any company.
- `void-keeps-the-live-company` reads the company of any bill with the ID.
- `bill-again-locks-its-own` locks any bill with the ID.
- `bill-again-one-paper` presses on one of two live bills.
- All five stop at their own sentence. The older `held-worth-void` now names
  the type alone, since the company is asked in two places.
  `not-billed-again-billed` names the new case too.
- Not proven by a break: the type in `open_item_bill_again` and the company
  of the customer's turn. The program refuses before either could matter.

A first independent read said REJECT at 0ee128e543, for the company of the
void and for the press with two live bills. Both are closed here. A second
read, by someone who wrote none of it, says ACCEPT at 0a017f73d7 with no must.

## Test it yourself

Run `test/postgres/money-asks-void.test.ts`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-AGAIN-COMPANY-1","base":"7914be8f311631626b825827cc93577199280756","head":"16ad565b4af08ddbfb94c40dc24a2ee0562feee6","changedPaths":["db/migrations/0548_bill_again_company.sql","db/schema.snapshot.json","docs/execution/packets/BATCH-313.md","docs/execution/packets/BILL-AGAIN-COMPANY-1.md","packages/postgres-provider/src/document-send.ts","packages/postgres-provider/src/open-item-voids.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/BILL-AGAIN-COMPANY-1.expected-red.json","test/evidence/HELD-WORTH-COMPANY-1.expected-red.json","test/evidence/MONEY-ASKS-1.expected-red.json","test/postgres/money-asks-hire.test.ts","test/postgres/money-asks-void.test.ts"],"symbols":[]}
```
