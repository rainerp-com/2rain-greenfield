/**
 * RECORD-TREE-1: the rows of an engine, in a list or added up in a report, kept
 * to those that name a record standing under one record, or that record itself.
 * What stands there is read by the shared walk in the snapshot of the rows, and
 * under the person's own conditions; `tree-asked.ts` asked their rights before.
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import type { RowsUnder } from '../../runtime/src/tree-asked.js';
import {
  ModuleRuntimeInterpreterError,
  recordsInTree,
} from './module-runtime-interpreter.js';

/** The rows that count, for one statement. */
export interface NamedUnder {
  readonly columnId: string;
  /** What the column says of each such record: its type and its ID. */
  readonly names: readonly string[];
}
/** `why`: too many stand there, or too deep, in the words of the tree. */
export async function namedUnder(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  company: string,
  { columnId, tree, top, named }: RowsUnder,
): Promise<NamedUnder | { readonly why: string }> {
  try {
    const found = await recordsInTree(
      client,
      storage,
      tree,
      top,
      named.map((one) => ({ ...one, withTop: true as const })),
      { legalEntityIds: [company] },
    );
    return {
      columnId,
      names: [...(found ?? [])].flatMap(([entityId, records]) =>
        records.map(({ id }) => `${entityId} ${id}`),
      ),
    };
  } catch (error) {
    if (
      error instanceof ModuleRuntimeInterpreterError &&
      (error.code === 'MODULE_RECORD_TREE_TOO_LARGE' ||
        error.code === 'MODULE_RECORD_TREE_TOO_DEEP')
    )
      return { why: error.message };
    throw error;
  }
}
/** Whether a row is one of them; `column` is its column in the statement. */
export const namedUnderSql = (
  { names }: Pick<NamedUnder, 'names'>,
  column: string,
  bind: (value: unknown) => string,
) => `coalesce(${column} = ANY(${bind(names)}::text[]), false)`;
