/**
 * CODE-READ-1: what engines declare (`engine-sources.ts`) as reads of a company's
 * own query: the rows of a source, and a figure beside the records of a list.
 *
 * An engine's reader "asks for no right", so every right is asked here first, by
 * the ONE function that lists use for it (`restsAsker`), and for ALL of a source:
 * a list may leave out a part and say so, a program would work with the rest as
 * if it were the whole. The rows are read on the snapshot the query's other
 * reads stand in. This file names no engine.
 */
import type { PoolClient } from 'pg';

import type {
  EngineColumnDeclaration,
  EngineRests,
  ProvidedFigure,
  ProvidedSource,
} from '../../canonical-model/src/engine-sources.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import type { AllowedRests } from '../../runtime/src/engine-rests.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { companyDays } from './condition-sql.js';
import { columnText, engineRelationSql } from './engine-relation-sql.js';
import { personOf } from './engine-source-list.js';
import {
  engineSourceReader,
  type EngineReadAt,
  type EngineRelation,
} from './engine-source-reads.js';

export type EngineRowText = Readonly<Record<string, string | null>>;
export type EngineRows = ReadonlyMap<string, EngineRowText> | 'tooMany';

/** All of these rights, or null; and what keeps the person to their own. */
export async function everyRight(
  ask: (rests: EngineRests) => Promise<AllowedRests | null>,
  rests: readonly EngineRests[],
): Promise<ReadonlyMap<string, readonly OwnRecordsPlan[]> | null> {
  const own = new Map<string, readonly OwnRecordsPlan[]>();
  for (const one of rests) {
    const may = await ask(one);
    // A name that is kept would be handed on as if the row had none.
    if (!may || may.hidden.size) return null;
    may.own.forEach((plans, queryId) => {
      if (plans.length) own.set(queryId, plans);
    });
  }
  return own;
}

export interface EngineReading {
  readonly client: PoolClient;
  readonly view: RequestRuntimeView;
  readonly storage: StorageTargetPayloadV1;
  readonly company: string;
  readonly own: ReadonlyMap<string, readonly OwnRecordsPlan[]>;
  readonly remaining: () => number;
}

const at = async (reading: EngineReading): Promise<EngineReadAt> => ({
  client: reading.client,
  view: reading.view,
  storage: reading.storage,
  companies: await companyDays(reading.client, [reading.company]),
  person: await personOf(reading.client),
  own: reading.own,
  hidden: new Set<string>(),
  remaining: reading.remaining,
});

async function rowsOf(
  client: PoolClient,
  relation: EngineRelation,
  columns: readonly EngineColumnDeclaration[],
  limit: number,
): Promise<EngineRows> {
  if (relation.kind === 'tooMany') return 'tooMany';
  const values: unknown[] = [];
  const { text, columnName } = engineRelationSql(
    relation,
    columns,
    (value) => `$${String(values.push(value))}`,
  );
  const { rows } = await client.query<Record<string, string | null>>(
    `WITH r AS (${text})
     SELECT r.row_id${columns
       .map((column) => {
         const name = columnName(column.columnId);
         return `, ${columnText(`r.${name}`, column)} AS ${name}`;
       })
       .join('')}
       FROM r ORDER BY r.row_id LIMIT $${String(values.push(limit + 1))}::int`,
    values,
  );
  if (rows.length > limit) return 'tooMany';
  return new Map(
    rows.map((row) => [
      row.row_id!,
      Object.fromEntries(
        columns.map(({ columnId }) => [
          columnId,
          row[columnName(columnId)] ?? null,
        ]),
      ),
    ]),
  );
}

/** The rows of a whole source, at most `limit` of them. */
export async function readEngineSource(
  reading: EngineReading,
  source: ProvidedSource,
  columns: readonly EngineColumnDeclaration[],
  limit: number,
): Promise<EngineRows> {
  const reader = engineSourceReader(source.provider);
  if (!reader.source)
    throw new Error(`Engine source ${source.sourceId} has no reader`);
  const relation = await reader.source(
    await at(reading),
    source.sourceId,
    source.parts.map(({ partId }) => partId),
  );
  return rowsOf(
    reading.client,
    relation,
    columns,
    Math.min(limit, source.limits.rows),
  );
}

export const figureColumns = (
  figure: ProvidedFigure,
): readonly EngineColumnDeclaration[] => [
  { columnId: figure.figureId, label: figure.label, value: figure.value },
  ...(figure.beside ?? []),
];

/** One figure of these records, by the record's ID; a record without an entry
 * has no value. */
export async function readEngineFigure(
  reading: EngineReading,
  figure: ProvidedFigure,
  recordIds: readonly string[],
): Promise<EngineRows> {
  if (!recordIds.length) return new Map();
  const reader = engineSourceReader(figure.provider);
  if (!reader.figure)
    throw new Error(`Engine figure ${figure.figureId} has no reader`);
  if (recordIds.length > figure.limits.rows) return 'tooMany';
  const relation = await reader.figure(
    await at(reading),
    figure.figureId,
    recordIds,
  );
  return rowsOf(
    reading.client,
    relation,
    figureColumns(figure),
    recordIds.length,
  );
}
