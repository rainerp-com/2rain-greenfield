Verdict: ACCEPT
0d485cfe42f3cc1a2fc648ebf79dc61ae1b67f7e

# STANDING-YES-1: what changed after the ACCEPT at 2a69e93830

Read: 2a69e93830..0d485cfe42 and nothing else, by git only; I ran nothing. In the program one join in 0514 and one line in `render.ts`. RULE ZERO: no breach.

## Musts
None.

## The join in `standing_yes_told` (0514)
- **None twice.** Operation and key, with company group and environment, are the whole primary key of a receipt (0010), so each pair finds one at most. The `UNION` around it takes away what is the same, also where one document comes by both halves.
- **None left out.** The pairs of a payment are its create, its issue and its use, each with its own key; the database lets a receipt be written under a use only with the operation and key of one of them (0498). These are the same pairs that were compared before, now taken apart. `standing-yes-pays` asks that all three documents are told, and is green on GitHub at e33fd5429, whose 0514 is the one read here.
- **None of another company.** Receipt and use share company group and environment; the outer condition still holds both to those of whoever asks; the document has to be the one asked for. Which documents may be asked for is the caller's affair, as before.
- **The program's identity is no longer compared**, and need not be: the key belongs to one receipt alone, and the pairs count only where the use ended as done. A later void by a person has another key and is not told as the program's.
- It goes by the primary key now, so should 1 of the last read is cured. The comment is right, and the schema snapshot holds the same text.

## `standing-yes.ts` really stops at a warning
The entry 'stops' in `ai-warns` is true. All three ways (the warnings before a move, the review of what books or moves goods, the review of an engine's act) ask `readByAPerson` and throw `Waits` before anything is done. That is thrown inside the one transaction, so the use that was taken goes back with it, and the proposal waits for a person. A review that asks for a second look, and an engine's act that had to leave something out, stop it too. The two entries in `link-set-later` say what the code does: the proof is for the one act, record and input taken under the signed yes.

## The rest
- `render.ts`: a design without links no longer breaks the review; the field is then told in our words.
- `program-apps-signed` now asks the door itself, which asks its word before it asks who calls (0513). It is stricter than before, and green. `standing-yes-judge` is green at the commit read.

## Should
The test of the three documents compares a set, so it would not see one told twice. Comparing the number of rows as well costs one line. It holds nothing up.

## At the join
Two migrations, 0513 and 0514 here; both numbers have to be dealt anew in BATCH-309, where 0513 is taken. Their order has to stay.

## For the owner
Nothing new.

## What reading cannot settle
At the very commit read only `standing-yes-judge` ran. `-pays`, `-wishes` and `program-apps-signed` were green at e33fd5429; the other 16 files at 2a69e93830. The full run is the batch's.
