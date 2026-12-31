by OWNER-WHEN-STUCK-1, 2026-12-31T18:00Z

An ANSWERED new version can be approved by nobody in the real sign-in once answering is opened (it is closed today, so nobody is hurt, and it fails on the safe side: refused).
Found by OWNER-WHEN-STUCK-1 on packet/BATCH-304 at 2654399549, tried on PostgreSQL with the two triggers of 0490 taken off.
What: the staff worker puts the version up with the text "What was answered so that the new version fits: ..." (withAnswersGiven, customization-service.ts, where the review is prepared). The verifier's createApprovalOnClient (release-approval-service.ts) renders releaseDiffBinding plus withAssistantNote only, without the answers, and stops with REVIEWED_DIFF_MISMATCH. The person sees Confirmed, and it is never recorded.
Cure, before 0490 is taken off: the verifier builds the same text from the answers of the row, as it does with the assistant's note. A test: staff-owner-answers.test.ts has the whole way up to that point.
Whose: UPGRADE-REPAIR-1 / APP-COMPARISON. I do not touch it.
