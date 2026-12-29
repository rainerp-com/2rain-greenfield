Verdict: ACCEPT
8cb970bc5b161e0ccc7689f4ea48f0566932f177

No must. Everything for people outside stays closed. Read by git only: the join's own commits, the conflicts settled inside the eight merges, the migrations and the record. I ran no test; what the record says ran is its own word. Two small points below should be taken before the first page opens.

## 1. The conflicts: no protection was lost
- I compared every program line the five joined heads had added with what stands in the join. Whatever is gone is a line the join replaced on purpose, or one that batch 286 had changed itself later.
- `surface-runtime.ts`: first the frame (a page that may not stand in one leaves it before anything is read), then a scan, then the company's own page, then an address that starts a button. A single list of a page starts nothing. Right.
- `app-server.ts`, `writeHtml`: first the frame's changes, then the page script. Both scripts are allowed by their digest in the same header. Right.
- `billing-quote.ts`: one question for the record alone, main's. `start: planned?.start ?? booked.start` is kept, so what goes out late still counts from then.
- The outside page takes its parts from the shared list. The three kinds, their bytes and their digests are the same, held by a test written by hand before the move. A part for staff is refused on a page for outside.
- Tests that must turn red: 8,786, and the text each one changes stands exactly once in its file. None of batch 286 or of the pages is missing; the one the other three heads still had was taken out by batch 286.

## 2. Money: no path of a bill changed
- The new 0.00 needs `neverOut`, and only `price-of-time.ts` hands that over: the read-only sentence. The bill (`billing-generate.ts`) and "Charge so far" call the same function without it.
- `neverOut` is refused with an error if the history is of another record, of another revision, or shows any use. So 0.00 cannot be told of something that was out.
- It is told only while the record is cancelled now; opened again, it is priced again. It says "It was cancelled."
- `billing-generate.ts`, `charge-so-far.ts`, `billing-corrected.ts` and `arrears.ts` changed over main exactly as in the price piece already accepted.

## 3. Costs that are kept back
- The one list of `design-writes.ts` holds every way the old walk knew: buttons, opened records, exchanges, fills, bills to an own company, steps, page buttons. It knows more: forms, tasks, typed units, the words of a bill's line. So more is kept back than before.
- The two offered no more are right. The unit cost of a receipt line and the unit price of a purchase line start from the item's cost on their forms; they are what the company pays.
- **One narrow way is open that was shut (P1).** What goes into the amount of a bill's line is now left out for EVERY kind of bill, a supplier's bill or credit too. The reason given, "it is what the customer pays", is true only of a bill to a customer. If a button copies a cost straight into the line of a supplier's bill or credit, that amount was kept back and is now offered. A fill cannot write there, and an amount that is worked out from a cost is still followed.
- Why it does not block: nothing is open; amounts on supplier bills were already offered when typed by hand (a known limit in the record); and the owner is shown every amount by name, with "check that none of them is a cost".
- Cure, one line in `copiesOf`: leave out only the bills whose `direction` is `receivable`. With one case in the unit test.

## 4. An address with both `surface` and `outside`
- In a frame it is always sent to the whole window, before the method or anything else is asked, so also for a press. In the whole window it is the preview alone, which no frame may hold. No other mix: the preview is answered before any page of staff is drawn. Tested both ways.
- **Small (P2):** the preview has no page script, by design. It does have the owner's own buttons to open and to close. Batch 286 put its script on every page with a form so that a hand scanner presses no yes; here a scanner's Enter on a button that has the focus would press it. Harm is small: closing is the safe side, and opening still asks for a passkey on another page. Either say it in the record, or let the script stand in the staff's band only.

## 5. Migrations and the list FOR THE OWNER
- 0404 and 0405 are byte for byte the accepted 0395 and 0396. Nothing in 0398 to 0403 needs a lock right a login no longer has: the new locks are taken by functions that run with the owner's rights, or by the staff login, which keeps that right.
- The list names both roles, the login, the job, the three tables, the passkey kind, all functions a login may run and what is taken from everybody. I checked each against the two files: true.
- To make "every function" exact, add one sentence: beside these there are inner functions and guards on the tables that no login may run. And to the sessions' role: it holds the visitor's rights, which it needs in order to end their sessions.

## 6. Rule zero
Holds for what the join wrote. No page, record type, field or trade is named in program code. The scan cure asks any page of ours in any frame; the 0.00 asks any rule that bills by use. The names in the tests are made up.

## Not checked, and by whom it must be
The full run on GitHub, the pairs of blocks, and the six architecture tests that need a real Docker. The base's own reds in the record must be green or ruled on before the merge: they are not of this join.
