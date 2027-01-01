import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type pg from 'pg';

import type {
  CountedSort,
  PartThatRuns,
} from '../../customization/src/parts-that-run.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { quotedIdentifier } from './record-table.js';
import { withTrustedRequestTransaction } from './request-context.js';

/**
 * UPGRADE-REPAIR-1: what is under way in a part of the design that nobody could
 * end any more without it, in words: how many, who ends it, and where. It is
 * counted in the database (`under_way_before`, 0480), before a press and once
 * more inside the go-live. It knows nothing of why the part goes.
 */
export type { CountedSort } from '../../customization/src/parts-that-run.js';

const many = (count: number, one: string, more: string) =>
  `${String(count)} ${count === 1 ? one : more}`;

/** CHANGE-ACT: `asks`: a request for a yes to an action that asks for something
 * else in the next design. It is taken back, and stops nothing. */
type ToldSort = CountedSort | 'asks';

type Told = Pick<PartThatRuns, 'label' | 'corrected'> | undefined;
const of = (part: Told, before = ' of ') =>
  part ? `${before}“${part.label}”` : '';

const WORDS: Readonly<
  Record<
    ToldSort,
    {
      readonly now: (count: number, part: Told) => string;
      /** A design without the act that ends it does not go live. */
      readonly end: (part: Told, one: boolean) => string;
      /** It does go live, for it is a way back. */
      readonly until: string;
    }
  >
> = Object.freeze({
  clock: {
    now: (count, part) =>
      `${many(count, 'person is', 'people are')} on the clock${of(part)} now`,
    end: (part, one) =>
      `and could not clock out any more. ${one ? 'They clock out first' : 'Each of them clocks out first'}${part?.corrected ? ', or somebody who may correct time ends it for them on the record' : ''}.`,
    until: 'and cannot clock out',
  },
  out: {
    now: (count, part) =>
      `${many(count, 'booking', 'bookings')}${of(part)} ${count === 1 ? 'is' : 'are'} out`,
    end: (_, one) =>
      `and could not be taken back any more. Take ${one ? 'it' : 'them'} back first, on the record that holds ${one ? 'it' : 'them'}.`,
    until: 'and cannot be taken back',
  },
  held: {
    now: (count, part) =>
      `${many(count, 'booking', 'bookings')}${of(part)} ${count === 1 ? 'is' : 'are'} still to come`,
    end: (_, one) =>
      `and could not be called off any more. Cancel ${one ? 'it' : 'them'} first, on the record that holds ${one ? 'it' : 'them'}, or keep this and change it to fit.`,
    until: 'and cannot be called off',
  },
  approval: {
    now: (count, part) =>
      `${many(count, 'request waits', 'requests wait')} for a yes${of(part, ' to ')}`,
    end: (_, one) =>
      `and no yes to that is asked for any more. ${one ? 'It is' : 'They are'} taken back when this goes live, by this change and not by a person; whoever asked reads it on the record.`,
    until: '',
  },
  asks: {
    now: (count, part) =>
      `${many(count, 'request', 'requests')} for a yes${of(part, ' to ')} ${count === 1 ? 'waits, or has a yes that nobody used yet' : 'wait, or have a yes that nobody used yet'}`,
    end: (_, one) =>
      `and that asks for something else then. ${one ? 'It is' : 'They are'} taken back when this goes live, never counted as given; whoever asked reads on the record what changed, and asks again.`,
    until: '',
  },
});

export const underWayWords = (
  sort: ToldSort,
  count: number,
  part?: Told,
): string => {
  const { now, end } = WORDS[sort];
  return `${now(count, part)}, ${end(part, count === 1)}`;
};
/** The same where it can still be ended: it stops nothing. */
export const goesOnWords = (
  sort: ToldSort,
  count: number,
  part?: Told,
): string =>
  `${WORDS[sort].now(count, part)}. That stays as it is and can be ended as before.`;
/** The same before a step back, which goes through all the same. */
const untilWords = (sort: ToldSort, count: number, part: Told): string =>
  sort === 'approval' || sort === 'asks'
    ? underWayWords(sort, count, part)
    : `${WORDS[sort].now(count, part)} ${WORDS[sort].until} until the newer version is live again.`;

export interface UnderWay {
  readonly sort: CountedSort;
  readonly part: string;
  readonly many: number | string;
}
type ToldRow = Omit<UnderWay, 'sort'> & { readonly sort: ToldSort };
const said = (
  rows: readonly ToldRow[],
  parts: readonly PartThatRuns[],
  words: (sort: ToldSort, count: number, part: Told) => string,
) =>
  rows.map(({ sort, part, many: count }) =>
    words(
      sort,
      Number(count),
      parts.find(
        (one) =>
          one.sort === (sort === 'asks' ? 'approval' : sort) && one.id === part,
      ),
    ),
  );

/** What a press leaves open: in sentences, and whether it is refused for it. */
export interface LeftOpen {
  readonly says: readonly string[];
  readonly refused: boolean;
}
/** ROAD-SIGNED-1: what stays open after a step back, in sentences. */
export const stepBackSays = (
  rows: readonly UnderWay[],
  parts: readonly PartThatRuns[],
): readonly string[] => said(rows, parts, untilWords);
/** The same as it is counted now, before the way back to `back`. */
export async function underWayRows(
  runtime: pg.Pool,
  context: TrustedRequestContext,
  back: string,
): Promise<readonly UnderWay[]> {
  const { rows } = await withTrustedRequestTransaction(
    runtime,
    context,
    (client) =>
      client.query<UnderWay>(
        'SELECT sort, part, many FROM platform.under_way_before($1::uuid[]) ORDER BY sort, part COLLATE "C"',
        [[back]],
      ),
  );
  return rows.map((row) => ({ ...row, many: Number(row.many) }));
}
/** What a press would leave open, before it, for each release that somebody may
 * make live now. A way back is never refused. */
export async function underWayBefore(
  runtime: pg.Pool,
  context: TrustedRequestContext,
  next: readonly string[],
  /** The parts of the live design; read only where something is under way. */
  parts: () => Promise<readonly PartThatRuns[]>,
): Promise<ReadonlyMap<string, LeftOpen>> {
  if (!next.length) return new Map();
  const { rows } = await withTrustedRequestTransaction(
    runtime,
    context,
    (client) =>
      client.query<ToldRow & { release: string; back: boolean }>(
        'SELECT release::text, sort, part, many, back FROM platform.under_way_before($1::uuid[])',
        [next],
      ),
  );
  if (!rows.length) return new Map();
  const live = await parts();
  return new Map(
    [...new Set(rows.map(({ release }) => release))].map((release) => {
      const own = rows.filter((row) => row.release === release);
      const { back } = own[0]!;
      return [
        release,
        {
          says: said(own, live, back ? untilWords : underWayWords),
          refused:
            !back &&
            own.some(({ sort }) => sort !== 'approval' && sort !== 'asks'),
        },
      ];
    }),
  );
}
/** What the database refused inside the go-live. */
export const strandedWords = (rows: readonly UnderWay[]): string =>
  said(rows, [], underWayWords).join(' ');

/** How many records of the company have something saved in a field; one that is
 * archived is not counted, as in every list. */
export async function recordsWhere(
  runtime: pg.Pool,
  context: TrustedRequestContext,
  storage: StorageTargetPayloadV1,
  entityId: string,
  fieldId: string,
): Promise<number> {
  const entity = storage.entities.find((one) => one.entityId === entityId);
  const column = entity?.columns.find(
    ({ canonicalFieldId }) => canonicalFieldId === fieldId,
  );
  if (!entity || !column) return 0;
  const name = quotedIdentifier(column.physicalName);
  return withTrustedRequestTransaction(runtime, context, (client) =>
    withModuleRuntimeRole(client, async () => {
      const { rows } = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM north_star_module.${quotedIdentifier(entity.physicalTableName)}
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND ${quotedIdentifier(entity.archive.archivedAtColumn)} IS NULL
            AND ${name} IS NOT NULL AND ${name}::text <> ''`,
      );
      return Number(rows[0]!.n);
    }),
  );
}
