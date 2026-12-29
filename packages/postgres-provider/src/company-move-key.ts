import { uuidV5 } from './linked-step-runner.js';

/** INTERCO-STOCK-1: the request key under which a move between two own
 * companies makes, and posts, the document of one of them. The receipt under
 * it tells such a document from one that a person wrote. */
export const companyMoveKey = (document: string, does: 'make' | 'post') =>
  uuidV5(document, `company-move|${does}`);
