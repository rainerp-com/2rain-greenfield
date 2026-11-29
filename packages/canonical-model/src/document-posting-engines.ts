import { STOCK_ISSUE_BINDING_VERSION } from './document-posting-schema.js';
import { openItemPostingReaderFloors } from './open-item.js';
import {
  INVENTORY_DOCUMENT_POSTING_ENGINE,
  STOCK_ISSUE_OPERATION_READER,
} from './inventory-document-posting.js';
import {
  documentPostingCatalogTerms,
  type DocumentPostingEngine,
} from './document-posting.js';
import { LEDGER_DOCUMENT_POSTING_ENGINE } from './ledger-document-posting.js';

/**
 * The registered document-posting engines. A block naming any other
 * capability is refused at compile and at release load. An engine joins with
 * one row here and its own declaration file.
 */
export const DOCUMENT_POSTING_ENGINES: readonly DocumentPostingEngine[] =
  Object.freeze([
    LEDGER_DOCUMENT_POSTING_ENGINE,
    INVENTORY_DOCUMENT_POSTING_ENGINE,
  ]);

/** Preserve historical open-item floors unless another declaration raises the catalog. */
export function postingOperationReaderFloors(
  revision: unknown,
): readonly number[] {
  const floors = openItemPostingReaderFloors(revision);
  if (
    !documentPostingCatalogTerms(revision).some(
      ([, block]) =>
        typeof block === 'object' &&
        block !== null &&
        'bindingVersion' in block &&
        block.bindingVersion === STOCK_ISSUE_BINDING_VERSION,
    )
  )
    return floors;
  return [Math.max(STOCK_ISSUE_OPERATION_READER, ...floors)];
}
