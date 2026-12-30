Verdict: REVISE
cfe356769f10ed2c4560f73b8a0bef1a380fe45f

Read: `git diff f4f42c866b..cfe356769f`, with the functions it rests on. Read only; no test was run. "0414" is `db/migrations/0414_file_starts.sql`.

The must of the first read is cured, for files and for mail. One must is left: one condition in the new function. It comes from my own advice in the first read ("or the reader"), which went too far. When it is changed as below, with its test, no whole read is needed again: that one line and the test are enough.

## Must

**1. One paper that the reader cannot read stops all later ones of that workflow in that company, for hours. 0414:225-231 (`start_lane_full`, the line with `f.waits IS NOT NULL`).**

A lane is passed over as soon as one of its running runs has a paper that waits, for whatever reason. For a full day, the month's limit or a missing limit that is right: the next paper would wait for the same thing. `readerAway` is different. It is also written when the service answers an error to this ONE file (`workflow-papers.ts`, `#read`: every error but a refusal of our own check). The next paper may be read at once.

How it goes wrong: somebody hands in a photo that the service always answers with an error. It is tried ten times, after 10 seconds, 30, 90 and so on, at last after two hours and twice after six. In between the lane counts as full. Of the next photos some start in the short moments of a new try; the rest wait up to six hours at a time, some fifteen hours in all. The same for a workflow that begins by email: one bad attachment from outside holds up every later email of that workflow in that company. Before this change only that one paper waited. The same happens after the reader really was away for some hours: it is back, and new papers still wait for the next try of the old one.

*Cure:* only what holds for the whole lane passes it over at once: `f.waits IN ('dayFull','limitReached','noLimit')`. Papers that wait for the reader still count among the ten, so a reader that is really away gathers ten runs and no more. Correct the sentences at 0414:25-28 and 222-224 and the "Known" of the record.

*Test:* one running run whose reading waits with `readerAway` and is due again in six hours; the next file of the same workflow and company starts. The test that one waiting for `dayFull` is enough stays as it is. No new control is needed.

## Shoulds (not for this round, unless it is easy)

1. **Runs that only wait for a limit still take places in the totals** (known in the record). Five lanes of files with ten such runs each fill the 50, ten lanes of both fill the 100, until the next day or, when the month's money is gone, until somebody changes the limit. A workflow that reads no paper then waits as well. Now that a lane can hold only ten of them, such runs could be left out of the 50 and the 100.
2. **A start that fails each time keeps its turn.** Only starts that worked count as "had" in the order of turns. If every start of one workflow fails, its lane stays first, and a pass has 50 tries. It does not last: each file is put off by a minute more and given up after five, so the others wait some passes. Counting the tries of the last hour as turns would end it.
3. "Known" in the record says what is not checked with thousands of files. See the cost below: reading gives no reason for worry, but measure it once before anything is opened.

## The six questions

**1. One busy workflow keeps the others waiting: every way**

| Way | Now |
|---|---|
| Two workflows of one company | each is a lane; ten running fill it and the next one is served. Tested |
| The same workflow in two companies | two lanes; tested with a second company |
| Workflows with many files | they take turns, fewest starts in the last hour first, so the oldest pile is not always first. Tested |
| A run that waits for a limit | its lane is passed over; the others go on. Tested with a full day. Left over: should 1 |
| A paper that fails every time | holds up no other lane, but its own: the must |
| A start that fails every time | put off by itself, given up after five; should 2 |
| A run that fails | leaves the count when it is stopped, or stands still and no longer counts among the ten |
| A start by email | the same question and the same turns; a lane there is a workflow at a mailbox, and the ten count for the workflow in its company, also over two mailboxes. Tested. Its earlier limits (120 for a workflow, the hour of a mailbox, the share) all stand |
| Many lanes that are all passed over | the look has no page and no end before the last lane: it goes on behind them. Within a lane up to 200 files that may not start are settled in one call, and then the next lane is looked at |
| Two workers at once | one lock for the customer, taken before the counting and held until the run is made; each count sees what the one before did. A row that somebody else holds is passed over |

What stays by design: 120 starts an hour for one workflow in all its companies together, and 100 for all files. Who comes second may wait until the first starts of the other are an hour old, and is then served first.

**2. Shoulds 1 to 4**
- *Who hands in sees no run:* done in the one place that all doors ask (`runs()`), so also for the picture of the run and "Let it go on". Tested: who looks after it sees the run, who handed in sees none.
- *Words:* "A file that is handed in starts it."; a reading is "It read a file." or "It began to read a file.", also for mail. Tested for a file. "By an email" and "By the clock" appear only where no record is named, so a file is never called one of them.
- *A record that may not be opened:* the run stands still with the reason "may not", and nothing goes to the service. Tested with an empty answer put in the place of the read; a real rule for one's own records is not tested, and the record says so.
- *Files that started nothing:* counted by reason for seven days, also those of a start that ended or was replaced and when no start is left. Tested for "ended" and "another field".

**3. Test and controls.** `file-lane-passed-over` takes the question away: the first workflow fills the 50, and the photo of the other company still says "waits". `mail-lane-passed-over` lifts the ten: more than 15 start. Both are red for their own reason. `file-share-with-mail` and `mail2-over-its-share` were given a new number, because one workflow alone cannot fill the share any more; without the share the lane gives ten where five are left, so they still prove the share. Every line that a control of slice D breaks stands exactly once. "One that waits is enough" has a test and no control; that is fine.

**4. Rights and closed.** The snapshot has one new function, `start_lane_full`, which nobody but the owner of the database may call. No other right was added. `file_start_next`, `mail_start_next` and `workflow_standing` keep the logins they had. Nothing was opened: no deployment brings a reader, and each refusal where people sign in for real stands as before.

**5. Cost.** For each start the waiting rows are grouped once, as before. New for each lane: the starts of the last hour (by an index, at most 120) and the open runs of the workflow (by an index, at most 500 in a company). The number of lanes is that of workflows and companies, not of files. With all lanes full, a pass asks once and stops. All of it runs under the customer's lock on starts, up to 50 times in a pass; that was so before.

**6. What the cure made worse.** Only the must above. I looked for two more and found none: the limit of 500 open runs is now counted for each company, and the older check for workflows that ask a person counts in the same way, so no start is handed out that it would put off; and the changed list of clocks loses nothing for mail.

## For who joins it

As in the first read, and: `start_lane_full` must exist before `mail_start_next` and `file_start_next` are changed (it stands in the same migration, before both). The count of controls is 2720 here. 0414 now replaces two more pieces of text in `mail_start_next`; a later migration that states that function whole must carry them.

## For the owner

`start_lane_full` (inside, no login may call it): it says whether a workflow has enough under way in one company, so that the next one gets its turn. No new table and no wider right.
