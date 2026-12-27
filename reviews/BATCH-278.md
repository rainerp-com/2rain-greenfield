Verdict: ACCEPT
461ffdd886b8cb04a08198c99ed8a7a5c700153a
## Since the join review at 5201e4258: up to 461ffdd88, ACCEPT
Read with git only, nothing run: the commits of 278, the two last code commits of 277 (b402880d3, 37eb2cf5e) and all merges. Nothing wrong, no wider right, no weaker test.
- **`3c1878e46`.** The page that changes a link takes the tables from the release itself, which is there with or without files. It uses them only to find the link and name the records; who may read and change is asked as before. Before, a server without files offered the change and always refused it. Tested on such a server, with the same figures after.
- **`af86201d1`.** The company's zone is read once, and only when a sentence with a time is written. The same words and the same zone at both places.
- **`b402880d3`, `37eb2cf5e`.** At 0.125 in a field of two places the refusal says only that the price has more places than the field keeps: no figure, no list. The line's own words stay, under their own right. I also followed the other refusals of starting values: they name a field, a place or a list of records, never an amount. The database test was replaced by one of the sentence itself, because a line of the ready-made orders keeps 18 places; its control breaks that sentence.
- **Controls.** `54a993545` and `d39ea9e5f` put one exact reason where either of two was allowed: stricter. `1941d334e` gives `lu1b-undo-forgets-the-rent-alone` back exactly the text it had in 277, on the test that reaches the invoice of the rent alone.
- **Merges.** Every product file 277 changed since the reviewed join carries the same change here. In the save, the refusal uses the new sentence, and the older helper of the same name in `startFromPlaces` is another one and tells only names. The one difference in 277's control file is the followed customer, whose text 278 moved. Shards 1 to 735 stand once each in CI and all in package.json and the matrix; three test files of 278 only changed their number.
- **Watch the time:** `line-prices` went past its 900 s in 277's lane beside other work, and took 766 s here before the last sentence. A red there may be time only, but read it.

## The join review at 5201e4258
Join review of BATCH-278: LINK-SET-LATER-S3 (c6d93a6bc) and LOST-SAYS-1 (40f5ae2ff) on top of BATCH-277 (0242b9823). By reading only (git show, diff, grep); no test was run and no case below was reproduced. The gates of the joined tree were still open.

## In short
Nothing blocks. No text of 277 was lost, the locks stand in one order, and the last point of LOST-SAYS-1 is cured.

## The last point of LOST-SAYS-1 (fb5778677): cured
- `refuseOtherSteps` lets a gone step through only where the list ends a booking and the step ended as a move of another record. Gone hand-overs and gone steps with a receipt still refuse.
- `whatStays` names the record from what the press stored, and the action from the list of that release. A number that belongs to another step today cannot mislead it.
- The case (“Lost with its visit”, 11,300.00) has its test and one control. The two controls whose text moved still remove their protection.

## The five questions
1. **Joined by text, not by meaning: none found.**
   - *Functions.* 0353 restates three functions of older migrations; each is the newest text plus its one line. `contact_version_allowed` keeps 0349's check of linked names and adds the ended paper. 0354 and 0355 only add new functions. No piece here restates the closed parts, so 0352 stays the last text; “May be changed later” stands on the list that waits for its own review.
   - *Lines.* 277's loop is gone and `linesFollowing` is the only one, called with every link that changed. The stop at two equal prices, the “Since then” try and the reading of links that just followed are all kept.
   - *Locks.* Both kinds of list: keys and turns, charges, diaries, company, series, drafts, rows. `lock_records_allocations` (0355) names the same rows as 0352 for each thing, and takes them in one statement by key. A button that makes a record has the company before its source. Held money has the customer's turn before the job; a change of the customer only tries for that turn and never waits, so the two cannot cross.
   - *Controls.* 2,138 entries point at files that changed since batch 276; the text each one replaces stands there exactly once.
2. **Rulings and sums.** C1: the figure is read before the first write and the limit asked once at the end, and nothing of 277 or LOST-SAYS-1 stands between; 102.00 to 108.00 with 105.00 allowed is refused. C2: what is given back is added with its own sign, one sum for each line and document. C3 and C4 are whole. The order with a printed customer name goes from 102.00 to 108.00. **950.00 and 1,051.25 are not in this tree:** 1,051.25 stands only in LINES-MOVE-1 and the notes for batch 279, so I did not judge those two here.
3. **The undo of a loss.** Beside a link changed since: the visit moved then is named, the other one stays as it is (tested). While a step goes by a link, that link cannot be changed. A kind that is counted: its row is taken with the machine, in the loss and in the undo. A price from a list: the undo makes the invoice void and removes the line, and asks no price again.
4. **Papers and links.** After a change of customer the old paper is neither offered nor opened, and a link to send files ends. A name still needs its own right, for the old and for the new customer (tested both ways).
5. **Old releases.** Reader 261 is above every other. Only a design with the new choice asks for it, and nothing in an older design is refused. The undo reads the list of the release it was pressed in; without that list it refuses.

## Filed (no round)
- A paper that prints a name two links away (order, site, the site's owner): a change of that owner is made on the site, so it ends no paper of the order. What an old paper says was true when it was made.
- The issue of held money holds the job and then wants its number series; a list has the series first. Only a list that gives a number of that same series and also touches that job could meet it. At worst one of the two is told to try again.
- “May be changed later” stays closed for links of `linkedTable` and for links another record starts from: safe, already in the record.
- The archive of a line with steps takes its diary after the list's: already in the record.

## To run and keep
- All entries of the three control files (LINK-SET-LATER-S3, LOST-SAYS-1, BATCH-278) and the older ones the record lists. `hold-beside-a-change-of-customer` and `raise-beside-a-change-of-customer` matter most: the join moved a lock beside each.
- Because `lockDiaries` is new for every list: `batch-277-kind-races`, `batch-277-kind-lost`, `lost-says-locks`, `lost-says-pairs`, `lost-of-several-locks`, `batch-276-lost-beside`, `batch-276-undo-order`, `record-follows`, beside the three `batch-278-*`.
- Because the make button takes the company first: the tests of buttons that make records, `link-later-money`, `money-asks`.
- `customer-link-views` needed 404 s of its 600 s in the lane: watch its time.
- Take the later head of 277: eight of its controls name a reason that the runner cannot find.
