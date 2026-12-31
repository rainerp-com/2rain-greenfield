import { FORM_ACTS } from './form-acts.js';
import { STEP_CATALOG } from './step-catalog.js';

/**
 * CHAT-BLOCK-1: everything that can be DONE, in one index over the two files it
 * is kept in. `reviewed`: an act on a record, or behind a button, which a person
 * reads before the yes. `atOnce`: an act on a talk or a list of things to do,
 * which changes no record and is done at the press. No act stands in both.
 */
export const ACT_CATALOGUE = Object.freeze({
  reviewed: STEP_CATALOG,
  atOnce: FORM_ACTS,
});
