# CHANGE-MUST: a live box or link becomes a must, and every reader knows it

**For the owner.** 1. A company can say today: from now on this box, or this link, must be filled in. Records that are there already may still have nothing in it.
2. **Example.** A bicycle shop has 37 repairs without a frame number. It makes “Frame number” a must, “only new records”. A new repair without it is refused, by its name. The 37 stay as they are and can be worked on.
3. With “when next edited” each of the 37 is asked for it as soon as somebody edits it; closing or archiving one does not wait for it.
4. No figure counts one of the 37 as nothing in silence: whatever needs a value in every record goes on seeing a box that may be empty.
5. The box becomes a full must again only when no record lacks it any more; that is counted when the change goes live, with everybody else waiting, and refused with the number if one does.
6. Closed in the real sign-in, no new right. No question is yours.

Status: BUILDING
CI tier: pull request
Branch `packet/CHANGE-MUST` from 0f28da3051. RULE ZERO: no new block and no new kind; the box and the link of every record type take one more word.

## The design
**The mark** is `olderMayLack: 'newOnly' | 'whenEdited'` on a field or a link that MAY be empty (`presence: 'optional'`, `required: false`). It says: every new record is asked for it, older ones may lack it.
- Why on one that may be empty, and not beside `required` as the trial had it: “required” is read in some 200 places. Most of them trust it as “every record has it”. With the mark beside `required` each of them is silently wrong until it is changed, and next month's too. With the mark beside `optional` each of them is right without a change, and what has to learn the mark is only who ASKS a new record. If one of those is forgotten, the save is refused in words: loud, never silent.
- **It is given** on the box or the link itself, by `olderRecords` beside `required: true`, in every change that makes one.
- **It goes** when the same box is said to be a must without that word. Then the design says `required` and the column goes on allowing empty. At the go-live the database locks the table, counts what lacks a value, archived ones and every company's too, and refuses with the number if there is one.
- **One question**, `mustBeGiven(fieldOrLink)`: is a new record asked for it. Every reader that asks new records uses it.
- **A new record**: asked at the insert, where every writer passes, by the design and not by the column.
- **An old one**: `whenEdited` is asked in an edit, never in an action or an archive. What is there is never emptied, whichever answer.
- **Links**: the column stays as it is; the planner takes a link that becomes a full must over a column that may be empty, and nothing else moved.

## What CHANGE-BUILD-1 has to call
Written at the end of the build.
