by READ-BATCH-303, 2026-12-31T14:34Z

Small piece, companies apart, after BATCH-303 (found by the read join-13). The panel at the right can still be of another company than its page, with the words not sent of that company in it:
1. apps/web/src/surface-runtime.ts companyOfPage: '/' and '/?own=...' without a company take the last choice, and loadSidePanel asks for it again after the parts were read. Another page of the same person can come between.
2. The same file, explicitReport: no entry is resolved, so a report of company B opened while A was chosen last gets the panel of A, without any race.
Cure: one function in workspace-entry.ts that puts the proved company on the view alone and leaves the last choice as it is; call it in both places before loadShellMenu. Test: change the last choice between the page and its panel; and a report of the other company.
Needs a read, for it crosses companies.
