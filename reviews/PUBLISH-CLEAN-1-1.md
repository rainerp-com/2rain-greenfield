Verdict: REVISE
72a75e97efb0bc5816afea4ae516b4e303387267

Slice 1 of PUBLISH-CLEAN-1, read against 67912e75b1 by git only; nothing was run. The code does what the order asks and I found no fault in it. One existing test says the opposite of the new start, and that is the only must.

## Must
1. **`test/postgres/company-set-up-check.test.ts` turns red for certain.** It kills an approval at `beforeCleanup`, closes the program, starts it again with the same call as the new test, and then asserts that the companies the check left are STILL live (`'the start put them away, so it proves nothing'`). The start now archives them. The file is not in the diff and the record does not name it, so the whole run would find it after 40 minutes. It is also the proof that a company of a cut check gets no stock settings, and the control `company-of-a-cut-check` (`test/evidence/COMPANY-2.expected-red.json`) stands on it.
   Cure: turn the assertion round (none of `left` is live after the start) and do not drop it. Put it AFTER the one on `rows()` (`'the start took a company of a cut check for a real one'`), so that the control still turns red for the reason it names. That one keeps its worth: the companies are set up inside `selectBootRelease`, before the new clean-up, so they are still live when the start judges them, and a settings row made wrongly would stay. Run this file and that control again. Correct the comment or the record of COMPANY-2 only if it says they stay live.

## Shoulds
1. **The look every 30 seconds has no index for its time.** With at least one draft never published (the usual case), `leftoverChangeDocuments` asks by tenant, environment, release, revision and `recorded_at`, and names no record type. `trust_business_change_documents_recent_idx` is (tenant, environment, record_type, recorded_at), so without the type the time does not narrow the search, and no index begins with the release. So the cost of each look probably grows with all the company ever wrote (from the indexes; I ran no plan). Name the record types too, or measure it on a large company and write the figure in the record.
2. **Tell the owner that the clean-up holds the release lock.** It can last about a minute, and a signed-in person who saves a draft waits 10 seconds for that lock at most. The same is true during a check today, so it is no new kind of refusal, only a new moment for it.

## Looked at and right
- RULE ZERO: no record type, page or trade is named. No migration, login, right, function or table is new: the diff has none, and the record says so.
- What is archived: the proof of PUBLISH-RETRY-1, unchanged. A release that was live, or has its evidence, is never looked at. Checks at the start, in Customize and in the staff worker all run as the same runtime identity, so none is missed. Before each archive the change documents are read again; a record somebody changed stays and is told once.
- Two at one moment: the worker leaves while the lock is held, and looks again once it has it. A check that ended between the two looks is seen in the second.
- The later look: `next` is taken before the lock and the records are read, less five minutes, and moves only after a look that found nothing live. A failure leaves it where it was.
- A stop in the middle: each archive is a commit of its own, and the keys are salted afresh, so a second clean-up does not replay the first. The next approval of the same draft sees the earlier attempt and salts too.
- The check itself: `#withCandidateExecutor` is the old body moved; the omissions check, the scenarios and the clean-up run in the same order.
- A failure ends neither the start nor the pass; an old version that can no longer be loaded is told with its reason and tried again, at most every 30 minutes.
- The four controls name the reason they turn red for. The machine lists of `ci.yml` hold the same suites as before, and 910.

## For the owner's list
As the record has it: after a stop, trial records go at the next start or the worker's next look. Nothing is opened. While a publish runs undisturbed they are still seen; that is slice 2.

## At the join
The branch stands on 67912e75b1; BATCH-307 has moved on to b8caa12979.
