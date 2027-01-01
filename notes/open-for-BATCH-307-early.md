by DESK, 2027-01-01T00:16Z

FOR BATCH-307, from the desk, 00:16Z: your early check on GitHub, runs 53059374573 53059378078 53059381692 53059385320 53059388781 53059210702, at c2e1481bc31301d38faf1cbc35b2e9da0341a257
53059374573: 19 green, 1 not
RED postgres/document-templates.test.ts (job 164300433884)
  ✖ the compiled application serves real template PDFs through the production launcher (39.376381ms)
✖ approved template revisions publish governed PDFs, refuse hidden sources, and retire (361985.508211ms)
✖ failing tests:
✖ the compiled application serves real template PDFs through the production launcher (39.376381ms)
  AssertionError [ERR_ASSERTION]: CI did not build dist/apps/api/src/main.js before the production smoke (ci.yml build step)
    actual: false,
    expected: true,
53059378078: 14 green, 0 not
53059381692: 12 green, 0 not
53059385320: 19 green, 1 not
RED postgres/staff-owner-answers.test.ts (job 164300473702)
✖ the owner approves the answers they gave, where everybody else who can approve made a change (168383.182361ms)
✖ failing tests:
  AssertionError [ERR_ASSERTION]: the owner was offered their own answers while somebody without a change can approve
    actual: 'decision target unavailable',
    expected: 'decision requires a separate approver (another approver can now decide)',
53059388781: 17 green, 1 not
RED postgres/workflow-wait-day.test.ts (job 164300473342)
  ✖ the database and the table of words agree which run goes on (43.368587ms)
✖ a run that waits for a day, where nobody can say which day it is (182644.969911ms)
✖ failing tests:
✖ the database and the table of words agree which run goes on (43.368587ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
    actual: [ { reason: 'stale-release-pin', on: false, signed: null }, { reason: 'stopped-by-person', on: false, signed: null }, { reason: 'operator-cancelled', on: false, signed: null }, { reason: 'put-away', on: false, signed: null }, { 
    expected: [ { reason: 'stale-release-pin', on: false, signed: null }, { reason: 'stopped-by-person', on: false, signed: null }, { reason: 'operator-cancelled', on: false, signed: null }, { reason: 'put-away', on: false, signed: null }, 
53059210702: 5 green, 0 not
