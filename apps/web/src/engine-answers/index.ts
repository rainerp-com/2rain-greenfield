/**
 * RECORD-PARTS-1: the engines this app is composed with, each registering what
 * it knows of one record under its provider (`engine-source-reads.ts`). This is
 * the one place that lists them; the page that draws a part knows none.
 */
import './ai-limits.js';
import './billing.js';
import './bookings.js';
import './bulk-jobs.js';
import './codes.js';
import './other-names.js';
import './costing.js';
import './custody.js';
import './due.js';
import './history.js';
import './journals.js';
import './needs.js';
import './numbers.js';
import './papers.js';
import './presses.js';
import './price-of-time.js';
import './readiness.js';
import './record-tree.js';
import './stock.js';
import './supply.js';
import './time.js';
import './trees.js';
import './voids.js';

/** What a page may ask of them; it knows neither an engine nor the database. */
export {
  answersOfRecord,
  type EngineRecordAt,
} from '../../../../packages/postgres-provider/src/engine-source-reads.js';
export type { PriceOfTimeGateway } from './price-of-time.js';
export type { FiguresOfRecord } from '../../../../packages/postgres-provider/src/engine-figure-read.js';
export type { SourceRowsOfRecord } from '../../../../packages/postgres-provider/src/engine-source-list.js';
export type { LinkChangeGateway } from '../../../../packages/postgres-provider/src/link-change-gateway.js';
export type { RecordTreeLevels } from '../../../../packages/postgres-provider/src/record-tree-level.js';
