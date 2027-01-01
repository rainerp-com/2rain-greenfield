# BILL-AGAIN-COMPANY-1: "Bill it again" frees only its own bill

Status: BUILT, independent read and hosted controls pending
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

- Migration 0548 writes two functions of 0323 again. Their signatures,
  grants, order of locks and refusals stay. There is no new function or right.
- `open_item_bill_again` takes the company from the void, locks the bill in
  that company and frees only lines of that company and ID. It asks
  `open_item_paper_lines` (0544) which of them stand on a paper of this type,
  as the void does.
- `open_item_lines_let_go` counts a line as not to be billed again only
  through a void of the line's own company.
- The program takes the turn of the customer in the bill's company.
- A live line of another type with the same ID in the same company stops the
  press: "The lines on this bill could not be matched." Nothing is freed.

## Known and left open

- `open_item_lines_let_go` cannot tell two types with one ID in one company
  apart. The stored line does not hold its type. Such a line would be read as
  left unbilled, so it holds work back and never bills it twice.
- A void is stored once per type and ID. Two companies cannot both record a
  void for the same type and ID. The second is refused.

## Evidence

- `test/postgres/money-asks-void.test.ts` copies the supplied line of a voided
  bill to another company and to another type, with the same ID. The press
  refuses while the other type stands there, then frees its own line alone.
- `bill-again-own-company` frees by the ID alone, as before, and the bill of
  the other company can be billed twice.
- `let-go-own-company` reads a void of any company.

## Test it yourself

Run `test/postgres/money-asks-void.test.ts`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-AGAIN-COMPANY-1","base":"7914be8f311631626b825827cc93577199280756","head":"23a0d1d52a936a68c5798a8711800c03a54da2f5","changedPaths":["db/migrations/0548_bill_again_company.sql","db/schema.snapshot.json","packages/postgres-provider/src/open-item-voids.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/BILL-AGAIN-COMPANY-1.expected-red.json","test/postgres/money-asks-void.test.ts"],"symbols":[]}
```
