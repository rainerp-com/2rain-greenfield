/**
 * PARTS-1: a row that an engine stores by an INSERT of its own, held to what the
 * company put away (`absent-values.ts` is the one rule, for people and engines
 * alike). What the engine leaves empty gets the filler of the part; another value,
 * a link or an answer that is not there is refused by name, and the whole act with
 * it. Else 8 kg would lie there as 8 pieces, and nobody would see it.
 *
 * Which boxes those are stands in the release, with the create of the same type.
 * A type that nobody has an act to make keeps its boxes (`row-writers.ts`).
 */
import {
  absentId,
  absentIn,
  boxAway,
  judgeAbsent,
  plainNumber,
  type Same,
} from '../../canonical-model/src/absent-values.js';
import type { AbsentInput } from '../../canonical-model/src/parts-away-schema.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { dateTimeCheck } from './date-time-storage.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import { quotedIdentifier } from './record-table.js';

/** Stored columns by their own names, unquoted, and what goes into each. */
export type StoredRow<V> = Readonly<Record<string, V>>;
type Cells<V> = readonly (readonly [column: string, value: V])[];
/** What a row of one type is held to. */
export interface AbsentColumns {
  /** The row as it is stored, with the fillers in it. A row that was held
   * already is given back as it is, so whoever proves what was written asks the
   * same of what it expects. */
  row<V>(row: StoredRow<V>): StoredRow<V | string | boolean>;
  /** The same for a statement that is written out: quoted columns, in order. */
  cells<V>(cells: Cells<V>): Cells<V | string | boolean>;
  /** What an engine writes over a stored row: another value is refused as above,
   * and what stands in such a box stays as it is. */
  edit<V>(cells: Cells<V>): Cells<V>;
  /** A direct change to named columns cannot omit one of its assignments.
   * State the refusal before the update if there are rows to change. */
  changeProblem(cells: Cells<unknown>): ModuleRuntimeInterpreterError | null;
}

// A direct UPDATE must account for every assignment. It cannot silently
// drop a column as the ordinary editor can.
export function requireAllowedChange(
  absent: AbsentColumns,
  cells: Cells<unknown>,
): void {
  const problem = absent.changeProblem(cells);
  if (problem) throw problem;
}

interface CreateOperation {
  readonly effect?: {
    readonly kind?: unknown;
    readonly entity?: { readonly targetId?: unknown };
  };
  readonly inputContract?: { readonly absentInputs?: readonly AbsentInput[] };
}
/** What is not there on the records of this type in this release. */
function absentOf(catalog: unknown, entityId: string): readonly AbsentInput[] {
  const operations = (catalog as { readonly operations?: unknown } | null)
    ?.operations;
  // Never silence: an engine that does not know its release writes nothing.
  if (!Array.isArray(operations))
    throw new Error(
      `a row of ${entityId} is stored without the operations of its release`,
    );
  return absentIn(
    (operations as readonly CreateOperation[]).find(
      ({ effect, inputContract }) =>
        effect?.kind === 'createRecordEffect' &&
        effect.entity?.targetId === entityId &&
        inputContract !== undefined,
    )?.inputContract,
  );
}

/** As PostgreSQL stores the column: 10.000 is 10, and one moment is one. */
const sameIn =
  (type: string): Same =>
  (sent, fill) => {
    if (sent === fill) return true;
    const one = sent instanceof Date ? sent.toISOString() : String(sent);
    const other = String(fill);
    if (/^(?:numeric|integer|bigint|smallint)/u.test(type))
      return plainNumber(one) === plainNumber(other);
    if (type.startsWith('timestamp'))
      return new Date(one).getTime() === new Date(other).getTime();
    return one === other;
  };

const NOTHING: AbsentColumns = {
  row: (row) => row,
  cells: (cells) => cells,
  edit: (cells) => cells,
  changeProblem: () => null,
};

export function absentColumns(
  storage: Pick<StorageTargetPayloadV1, 'entities' | 'relations'>,
  catalog: unknown,
  entityId: string,
): AbsentColumns {
  const absent = absentOf(catalog, entityId);
  if (!absent.length) return NOTHING;
  const entity = storage.entities.find((one) => one.entityId === entityId);
  const columns = absent.map((one) => {
    const id = absentId(one);
    const field = entity?.columns.find((c) => c.canonicalFieldId === id);
    const stored =
      'relationId' in one
        ? storage.relations.find(({ relationId }) => relationId === id)
            ?.relationColumn
        : field;
    if (!entity || !stored)
      throw new Error(`${entityId} does not store ${id}, which is put away`);
    return {
      one,
      column: stored.physicalName,
      same: sameIn(field?.postgresqlType ?? 'uuid'),
      // A moment that is kept with its place is more than one column.
      split: field !== undefined && dateTimeCheck(entity, id) !== undefined,
    };
  });
  const held = <V>(row: StoredRow<V>): Record<string, V | string | boolean> => {
    const made: Record<string, V | string | boolean> = { ...row };
    for (const { one, column, same, split } of columns) {
      const judged = judgeAbsent(one, row[column], 'new', same);
      if (judged === 'asSent') continue;
      if ('refused' in judged)
        throw new ModuleRuntimeInterpreterError(
          'MODULE_FIELD_VALUE_NOT_ALLOWED',
          judged.refused,
          absentId(one),
          { part: one.part },
        );
      const has = row[column];
      if (has !== undefined && has !== null && has !== '') continue;
      if (judged.write === undefined) continue;
      if (split)
        throw new Error(`${absentId(one)} has a filler of several columns`);
      made[column] = judged.write;
    }
    return made;
  };
  const quoted = new Map(
    columns.map(({ column }) => [quotedIdentifier(column), column]),
  );
  const known = <V>(cells: Cells<V>) =>
    cells.flatMap(([name, value]) => {
      const column = quoted.get(name);
      return column === undefined ? [] : [[column, value] as const];
    });
  const boxes = new Set(
    columns.flatMap(({ one, column }) =>
      boxAway(one) ? [quotedIdentifier(column)] : [],
    ),
  );
  return {
    row: held,
    changeProblem: (cells) => {
      for (const [name, sent] of cells)
        for (const { one, column, same } of columns) {
          if (quoted.get(name) !== column) continue;
          const judged = judgeAbsent(one, sent, 'edit', same);
          if (judged !== 'asSent' && 'refused' in judged)
            return new ModuleRuntimeInterpreterError(
              'MODULE_FIELD_VALUE_NOT_ALLOWED',
              judged.refused,
              absentId(one),
              { part: one.part },
            );
        }
      return null;
    },
    edit: (cells) => {
      held(Object.fromEntries(known(cells)));
      return cells.filter(([name]) => !boxes.has(name));
    },
    cells: <V>(cells: Cells<V>) => {
      const mine = known(cells);
      const made = held<V>(Object.fromEntries(mine));
      const written = new Set(mine.map(([column]) => column));
      return [
        ...cells.map(([name, value]) => {
          const column = quoted.get(name);
          return [name, column === undefined ? value : made[column]!] as const;
        }),
        ...[...quoted].flatMap(([name, column]) => {
          const value = made[column];
          return written.has(column) || value === undefined
            ? []
            : [[name, value] as const];
        }),
      ];
    },
  };
}

/** The columns and the parameters of such a statement, after those it has. */
export const cellsSql = (
  cells: Cells<unknown>,
  after: number,
): { readonly columns: string; readonly values: string } => ({
  columns: cells.map(([column]) => `, ${column}`).join(''),
  values: cells.map((_, at) => `, $${String(after + at + 1)}`).join(''),
});
