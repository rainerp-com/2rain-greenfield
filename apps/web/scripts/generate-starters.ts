import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import {
  READY_ROLES,
  STARTERS,
} from '../../../packages/domain/src/starters/index.js';

// STARTER-INSTALL-1: the ready-made apps, written as data beside the
// application release; the staff ERP reads the file, never the module. A unit
// test holds the file to its source. Run prettier on it afterwards.
await writeFile(
  resolve(import.meta.dirname, '../release/starters.json'),
  `${JSON.stringify(STARTERS, null, 2)}\n`,
);
// LOOK-ONLY-1: and the roles that are ready to be given.
await writeFile(
  resolve(import.meta.dirname, '../release/ready-roles.json'),
  `${JSON.stringify(READY_ROLES, null, 2)}\n`,
);
