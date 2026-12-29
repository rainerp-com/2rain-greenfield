Verdict: ACCEPT
a4a29c2b1446ee7125c72d84e5f75f8932129c79

Read with git only: the difference add157af5e..a4a29c2b14 against the two musts and two shoulds of claude/review-MAIL-2-code-r2. Nothing was run by the reader.

- Must 1: a quote inside a comment makes the line one that cannot be read; the test holds both lines of the review (none, and failed with dmarc=fail behind it).
- Must 2: a look that finds the scanner away gives back its own try alone; the test puts an away look and a silent one between the kills, and the message behind comes at the third.
- Shoulds: the harmless file has 20 seconds; a file is checked twice before it is named. Both tested.
- Run by the lane: mailbox-reading 19/19, mail-parts 17/17, two controls, both type checks, the snapshot. workflow-mail and mail-received-lists were not run again after these lines; the batch's full run covers them.

Joins a batch after MAIL-1. Migrations are renumbered at the join. Closed; the owner's list is unchanged.
