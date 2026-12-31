/**
 * CODE-ROOM-1: said by a test file that runs programs of a company in its own
 * process: it holds no customer's login. Whoever says nothing runs nothing.
 */
import { companyCodeRunsHere } from '../../packages/postgres-provider/src/company-code-place.js';

companyCodeRunsHere();
// A test is loaded in one way and what the application loads on demand (an
// upgrade being prepared) in another, each with a copy of that module. The
// built application has one. The second copy is told as well.
void import('../../packages/postgres-provider/src/company-code-place.js').then(
  (again) => {
    again.companyCodeRunsHere();
  },
);
