/**
 * The reading halves of the engines' sources and figures that need nothing but
 * the database, registered by being imported: for the serving process, and for
 * the worker that runs a company's own workflows. Every source a workflow may
 * read (`readableByWorkflow`) has its reader here; a company's own query brings
 * its own.
 */
import './choice-read.js';
import './due-again-read.js';
import './mail-read.js';
import './online-payment-read.js';
import './odd-source-read.js';
import './open-documents-read.js';
import './outside-rows-read.js';
import './paper-read.js';
import './place-plan-read.js';
import './program-app-read.js';
import './ready-before-read.js';
import './record-under-read.js';
import './reminders-read.js';
import './books-start-read.js';
import './row-make-read.js';
import './standing-open-read.js';
import './currency-read.js';
import './step-due-read.js';
import './stock-source-read.js';
import './tax-source-read.js';
import './time-read.js';
