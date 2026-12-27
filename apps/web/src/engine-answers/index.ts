/**
 * RECORD-PARTS-1: the engines this app is composed with, each registering what
 * it knows of one record under its provider (`engine-source-reads.ts`). This is
 * the one place that lists them; the page that draws a part knows none.
 */
import './billing.js';
import './bookings.js';
import './costing.js';
import './custody.js';
import './due.js';
import './history.js';
import './journals.js';
import './papers.js';
import './presses.js';
import './stock.js';
import './supply.js';
import './time.js';
import './voids.js';
