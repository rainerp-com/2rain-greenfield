import { createHash } from 'node:crypto';

import { canonicalize } from '@north-star/canonical-model';

import type { ImmutableJsonValue } from '../request-runtime-view.js';
import {
  assertExactKeys,
  isRecord,
  malformed,
  SharedListContractError,
} from './contract.js';
import type { SharedListQueryRequest } from './index.js';

/**
 * CURSOR IDENTITY. A page window only means something against the exact query
 * shape it was minted for, so the binding digest covers every member that can
 * move a row into or out of the set -- archive inclusion, match mode, search,
 * sort, relation labels, the parent scope, progress, figures and before
 * filters -- and the cursor carries a checksum over that digest. A cursor
 * minted for one shape, one parent or one relation therefore cannot decode
 * against another; it is refused rather than silently reinterpreted as an
 * offset into a different set.
 */
const SHARED_LIST_CURSOR_VERSION = 'northstar.shared-list-cursor/v1' as const;

export function encodeSharedListCursor(
  queryId: string,
  query: SharedListQueryRequest,
  nextOffset: number,
  /** The instant "today" was read at: the next page is of the same one. */
  asOf: string | null = null,
): string {
  if (!Number.isSafeInteger(nextOffset) || nextOffset < 1) {
    throw new SharedListContractError(
      'LIST_CURSOR_INVALID',
      'list cursor offset must be a positive safe integer',
    );
  }
  const bindingDigest = sharedListBindingDigest(queryId, query);
  const unsigned = {
    bindingDigest,
    offset: nextOffset,
    schemaVersion: SHARED_LIST_CURSOR_VERSION,
    ...(asOf === null ? {} : { asOf }),
  };
  const checksum = digestCanonical(unsigned);
  return Buffer.from(canonicalize({ ...unsigned, checksum })).toString(
    'base64url',
  );
}

export function decodeSharedListCursor(
  cursor: string,
  expectedBindingDigest: string,
): { readonly offset: number; readonly asOf?: string } {
  try {
    const decoded: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    if (!isRecord(decoded)) throw new Error('not an object');
    const { asOf, ...closed } = decoded;
    assertExactKeys(closed, [
      'bindingDigest',
      'checksum',
      'offset',
      'schemaVersion',
    ]);
    if (
      decoded.schemaVersion !== SHARED_LIST_CURSOR_VERSION ||
      decoded.bindingDigest !== expectedBindingDigest ||
      typeof decoded.checksum !== 'string' ||
      !Number.isSafeInteger(decoded.offset) ||
      Number(decoded.offset) < 1 ||
      (asOf !== undefined &&
        (typeof asOf !== 'string' || new Date(asOf).toISOString() !== asOf))
    ) {
      throw new Error('cursor values are invalid');
    }
    const expectedChecksum = digestCanonical({
      bindingDigest: decoded.bindingDigest,
      offset: decoded.offset,
      schemaVersion: decoded.schemaVersion,
      ...(asOf === undefined ? {} : { asOf }),
    });
    if (decoded.checksum !== expectedChecksum) {
      throw new Error('cursor checksum is invalid');
    }
    return {
      offset: Number(decoded.offset),
      ...(asOf === undefined ? {} : { asOf: asOf as string }),
    };
  } catch {
    throw new SharedListContractError(
      'LIST_CURSOR_INVALID',
      'list cursor is malformed, altered, or belongs to another query shape',
    );
  }
}

export function sharedListBindingDigest(
  queryId: string,
  query: Pick<
    SharedListQueryRequest,
    | 'includeArchived'
    | 'matchMode'
    | 'parentScope'
    | 'referenceScope'
    | 'recordIds'
    | 'afterRecordId'
    | 'fieldFilters'
    | 'relatedFilter'
    | 'progress'
    | 'figures'
    | 'sending'
    | 'beforeFilters'
    | 'viewerFilters'
    | 'linkedFilters'
    | 'conditions'
    | 'source'
    | 'relationLabels'
    | 'referenceLabels'
    | 'search'
    | 'searchChildren'
    | 'sort'
  >,
): string {
  return digestCanonical({
    includeArchived: query.includeArchived,
    matchMode: query.matchMode,
    // The parent belongs to cursor identity: a page window for parent A is
    // meaningless against parent B or against a different relation, so a cursor
    // minted under one parent scope must not decode under another.
    parentScope: query.parentScope,
    ...(query.referenceScope ? { referenceScope: query.referenceScope } : {}),
    ...(query.recordIds ? { recordIds: query.recordIds } : {}),
    // Nor is what stands behind one record what stands behind another.
    ...(query.afterRecordId ? { afterRecordId: query.afterRecordId } : {}),
    ...(query.fieldFilters ? { fieldFilters: query.fieldFilters } : {}),
    // Likewise a window over customers is not a window over suppliers.
    ...(query.relatedFilter ? { relatedFilter: query.relatedFilter } : {}),
    // A window over orders with something open is not a window over all of
    // them, and yesterday's "before today" is not today's.
    ...(query.progress ? { progress: query.progress } : {}),
    // A window over items short of stock is not a window over all of them.
    ...(query.figures ? { figures: query.figures } : {}),
    // A window over documents not sent is not a window over all of them.
    ...(query.sending ? { sending: query.sending } : {}),
    ...(query.beforeFilters ? { beforeFilters: query.beforeFilters } : {}),
    // A window over "my rows" is not a window over a different binding.
    ...(query.viewerFilters ? { viewerFilters: query.viewerFilters } : {}),
    // Nor is a window that leaves out the rows of some linked records.
    ...(query.linkedFilters ? { linkedFilters: query.linkedFilters } : {}),
    // Nor one of the rows whose values a view compares.
    ...(query.conditions ? { conditions: query.conditions } : {}),
    ...(query.source === undefined ? {} : { source: query.source }),
    queryId,
    relationLabels: query.relationLabels,
    // A window sorted or searched by customer name is not a window over ids.
    ...(query.referenceLabels
      ? { referenceLabels: query.referenceLabels }
      : {}),
    search: query.search,
    // A window of items found by their aliases is not one found without them.
    ...(query.searchChildren ? { searchChildren: query.searchChildren } : {}),
    sort: query.sort,
  });
}

function digestCanonical(value: unknown): string {
  return createHash('sha256').update(canonicalize(value)).digest('hex');
}

export function parseNullableCursor(
  value: ImmutableJsonValue | undefined,
): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || value.length < 1 || value.length > 2_048) {
    throw malformed('list cursor must be null or a bounded opaque string');
  }
  return value;
}
