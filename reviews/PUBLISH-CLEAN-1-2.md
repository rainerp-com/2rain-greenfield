Verdict: ACCEPT
02bf16ff5b791e9060c50102e569e0f8af2db633

Second read of slice 1 of PUBLISH-CLEAN-1: only the difference 72a75e97e..02bf16ff5b (one commit), by git only; nothing was run. The must and both shoulds of the first read are cured. No must, no should.

## The must is cured
`company-set-up-check`: the assertion is turned round and not dropped, and it stands after the one on `rows()`. So `company-of-a-cut-check` still turns red first for the reason it names. That the companies were live when the start judged them stays proved: the test finds them live after the kill, and the start sets companies up in `selectBootRelease`, before the clean-up.

## The later look (`leftoverChangeDocuments`)
- It finds the same records as before. The record types come from the same table, the same company and environment, one after the other; each type is then read from the given time on. `record_type` is never empty in the table, so none is passed over, and the walk ends at the last one. An empty table gives no rows.
- All the old conditions (release, first revision, a person, that very person) still stand behind it, and company and environment stand in every part.
- The columns asked for are those of `trust_business_change_documents_recent_idx` (0492), in its order, and that index is on the branch already. The documents of what is found are still read whole, without the time, so a later change by somebody else is still seen.
- The first look, and the looks of the check itself, ask without a time and are the old question.
- The 114 ms and 3 ms are the lane's own figures, not measured here. The record does not say with which login or how many record types.

## The record
The owner's line on saving a draft while the clean-up runs is there, in plain words. No migration, login, right, function or table is new in this difference. RULE ZERO: no type, page or trade is named.

## For the owner's list
Nothing beyond the record: nothing is opened, and slice 2 is not in this commit.

## At the join
Take 02bf16ff5b, not the head of the branch: 4d6a92aa5 after it is the design of slice 2 and has a read of its own.
