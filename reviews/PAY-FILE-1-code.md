Verdict: REVISE
a77c91ce267125f69bd2fad3693a1862b144e7b5

Read with git only; nothing was run. Two musts, both small. The rest holds.

## Musts
1. **A file for the bank takes payments nobody approved, and voided ones.** `submitListFile` (`surface-runtime.ts` 9216 to 9258) hands every row of the view to `list_file_make`; neither asks whether a record of a type that posts has been posted. The trial's own view has `filters: []` (`pay-file-designs.ts` 114), and "Test it yourself" does not name a stage either.
   - *Draft.* Dee drafts a payment and types an account. Ann, who may issue, presses "Make the file (5)": the draft goes to the bank. The Issue, its second person and the warning "the account was changed" all stand on the Issue, so none of them is ever asked. This goes round "one prepares, one approves" and "a changed number goes to a person".
   - *Void.* File 1 is taken back because payment P was wrong, P is voided, the file is made again from the same view: P is in it and is paid.
   - *Void after the file.* File 3 is made, P is voided, and somebody else downloads file 3 again (9198): the stage is not in the text, so the digest is the same and the file leaves without a word. Only the one who voided was told.
   - **Cure.** For a type that posts (`fileActOf` knows it), only records that are posted and not voided stand in a file. Any other refuses the whole file and is named with its stage. Ask it in the transaction that makes the file, with the records locked, so a void at the same moment is seen. The download of a kept file asks the same and says which record was voided and that the file is to be taken back. Test the three cases above, and a void at the same moment; one control for the draft and one for the void.
2. **The sum is told to who may not see the amount.** "Files made" on the page (5468, `sumWords` in `list-file-pages.ts` 181) and the source's "Adds up to" (`files-source-read.ts` 51) write the stored sums for everybody who may read the type.
   - Reed dues, "Owed" hidden from a role: the column is gone from its list, and above it stands "2 records, Owed CAD 11.05". A file of one record tells the amount itself. On the page, a role that sees only its own records reads the count and sum of everybody's too; the source already keeps that from it. Payments are not touched by this: their amount cannot be hidden.
   - **Cure.** Keep the column or field beside each stored sum, and tell a sum only to who sees that field. Who sees only a part of the records gets no counts or sums on the page, as in the source. A test with a hidden field and with own records only, on Reed dues, page and source; one control.

## Shoulds
- A kept view without a layout leaves a hidden column silently out (`fileText`, 9075), and the file counts. Refuse it as a layout does; the record says so already.
- A single Issue with "warn": a change between the review and the yes is not told, only "refuse" is asked again. Other moves stop at a warning nobody has read, and ticked rows ask again. Do the same here.
- A layout with amounts, but no sum and no currency column, writes CAD and USD rows side by side. Refuse two currencies there too, or ask for the currency column.
- The next number is taken from the newest by time (`list-files.ts` 276). A clock set back stops the view with "try again" for good; take the highest number.
- Two views for one bank each count from 1. One sentence in the form.

## What holds
- RULE ZERO: only the saved view, a rule on an action, a paper and a source; no bank, country or type by name. The proof stands on Reed dues.
- Both changes of the design read are built: the right of the Issue, asked inside the database; several records in a row, rows filled up, digit sum with the last n kept.
- Count and sum come from the same exact values as the rows, in whole cents; too long, below zero, finer than a cent, unknown currency and two currencies in a sum refuse. The digit sum takes the first digits asked for and keeps the last n.
- Same record in two files: a unique index, one after the other under a lock, the same press once, from any view. A robot makes none and takes none back.
- An issued payment cannot be edited, so its account stays the approved one. No account number is stored. Who may not see the account is refused when a layout needs it.
- Undoing a whole press cannot touch payments. Voiding one says which file it stands in.
- The nine controls aim at the line they name; each has its test.

## The owner's list
Complete for tables, logins and rights: two tables without any login; three functions for `north_star_runtime`; no new right, role or login. Add one line in plain words: two inner functions, given to nobody, keep a made file from being changed and tell the maker's name only to who shares a company with them.

## At the join
`staff_member_closed_part` equals 0407 here and on main b4d5630f7b, plus four lines; nothing is lost. 0408 becomes 0424. Readers 293 (twice) and 294 and shards 743 and 753 are provisional.
