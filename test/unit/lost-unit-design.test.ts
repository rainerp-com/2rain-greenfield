/**
 * LOST-UNIT-1B without a database: the owner composes “Report lost” from the
 * form's own choices, and the application compiles.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { compileLost } from '../helpers/lost-unit-compiled.js';

test('“Report lost” is composed in Customize from listed steps, and compiles', () => {
  const { lists } = compileLost();
  assert.deepEqual(lists['Report lost'], [
    'endLost',
    'moveBooked',
    'addLine',
    'makeSlip',
    'takeStock',
    'billTime',
    'billLines',
    'setField',
    'issueBill',
  ]);
  assert.deepEqual(lists['Undo report lost'], ['takeBack']);
});
