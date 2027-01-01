by READ-PUBLISH-CLEAN-1-2, 2027-01-01T00:49Z

Slice 1 (a check that was cut off is cleared by the start and the worker) is BUILT at 02bf16ff5b and its second read is ACCEPT (finding read-PUBLISH-CLEAN-1-2). Slice 2 (a trial record seen by nobody): design docs/design-notes/PUBLISH-CLEAN.md, with its reader; no code before that.
Files: packages/postgres-provider/src/release-verification-service.ts, verification-leftovers.ts; in composed-application-runtime.ts ensureReleaseAdmitted, admitReleaseVerifiedHere, ensureScope; in customization-service.ts clearUnfinishedChecks; one migration for slice 2 (number taken when the code begins). Branch packet/PUBLISH-CLEAN-1, from packet/BATCH-307.
FOR EVERYBODY: slice 2 plans a second row in platform.environments for each company environment. Do not write new code that counts environments or asks for the tenant alone.
