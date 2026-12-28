/**
 * IMPORT-BOOKS-1: a page for rows that comes with an engine, as a change holds
 * it. The engine says which (`openBillsPage`, `budgetPage`). It is written into
 * the change when it is drafted, whole, as an entry a company could have made
 * itself in “Records from a file”; applying the change copies it. So a word or
 * a column an engine puts another way is one for the next company, and changes
 * nothing a company has.
 */
import { z } from 'zod';

import { fileImportDesignShape } from '../../canonical-model/src/file-import.js';

export const WrittenPage = z.strictObject(
  fileImportDesignShape(z.string().min(1).max(256)),
);
export type WrittenPage = z.infer<typeof WrittenPage>;
