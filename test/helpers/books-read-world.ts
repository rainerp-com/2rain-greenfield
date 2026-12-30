/**
 * BOOKS-READ-1: a company that made up barges this morning: wide records, each
 * bound to a harbour, with crates on them as lines. No code names any of it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  draftReport,
  reportTargets,
} from '../../packages/customization/src/report-revision.js';
import { applied } from './books-ask-design.js';
import type { Bag } from './books-ask-world.js';
import type { Json } from './monthly-books-designs.js';
import type { MarksWorld } from './result-marks-world.js';

const NS = 'northstar.app';
export const BARGE = `${NS}:entity.custom_barge`;
export const BARGES = `${NS}:query.custom_barge_list`;
export const CRATES = `${NS}:query.custom_barge_lines_list`;
export const HARBOUR_LINK = `${NS}:relation.custom_barge_harbour`;
export const LINE_LINK = `${NS}:relation.custom_barge_lines_parent`;
export const BOUND_FOR = `${NS}:relation.custom_barge_lines_bound_for`;
export const HARBOUR_READ = `${NS}:permission.custom_harbour_read`;
export const barge = (local: string) => `${NS}:field.custom_barge_${local}`;

/** Fields that make a record wide, as papers with notes are. */
export const WIDE = Array.from(
  { length: 6 },
  (_, at) => `Remark ${String(at + 1)}`,
);
export const withBarges = (authored: Json): Json =>
  applied(authored, [
    {
      kind: 'addRecordType',
      label: 'Harbour',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addRecordType',
      label: 'Barge',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Berth', type: 'text' },
        ...WIDE.map((label) => ({ label, type: 'text' })),
      ],
    },
    {
      kind: 'addLink',
      entity: BARGE,
      label: 'Harbour',
      target: `${NS}:entity.custom_harbour`,
    },
    {
      kind: 'addLineTable',
      entity: BARGE,
      label: 'Crates',
      fields: [
        { label: 'Mark', type: 'text', required: true },
        { label: 'Holds', type: 'text' },
      ],
    },
    {
      kind: 'addLink',
      entity: `${NS}:entity.custom_barge_lines`,
      label: 'Bound for',
      target: `${NS}:entity.custom_harbour`,
    },
  ]);

/** And a report over the fields of their list: a line for each berth. */
export function withBargeReport(authored: Json): Json {
  const own = withBarges(authored);
  const target = reportTargets(own as never).find(
    ({ source }) => source.entityId === BARGE,
  );
  assert.ok(target, 'barges take no report');
  return applied(own, [
    draftReport(target, 'Barges by berth', {
      dimensions: [{ kind: 'direct', fieldId: barge('berth') }],
      filters: [],
      measures: [
        {
          kind: 'inline',
          measureId: `${NS}:measure.barges`,
          label: 'Barges',
          operator: { kind: 'count' },
        },
      ],
      outputs: [{ kind: 'table' }],
    } as never),
  ]);
}

/** Work on many things, eight at a time. */
export async function eightAtATime<T>(
  all: readonly T[],
  work: (one: T) => Promise<unknown>,
): Promise<void> {
  const left = all.values();
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (const one of left) await work(one);
    }),
  );
}

const numbers = (count: number) =>
  Array.from({ length: count }, (_, at) => at + 1);

export async function fillHarbour(
  w: MarksWorld,
  company: string,
  { barges, crates }: { readonly barges: number; readonly crates: number },
) {
  const make = async (local: string, values: Bag, relations: Bag = {}) => {
    const recordId = randomUUID();
    const made = await w.world.invoke(`${local}_create`, {
      recordId,
      legalEntityId: company,
      values,
      relations,
    });
    if (made.outcome !== 'succeeded') throw new Error(JSON.stringify(made));
    return recordId;
  };
  const harbours: Record<string, string> = {};
  for (const name of ['Slatequay', 'Fernmouth'])
    harbours[name] = await make('custom_harbour', {
      [`${NS}:field.custom_harbour_name`]: name,
    });
  const ids = new Map<string, string>();
  await eightAtATime(numbers(barges), async (at) => {
    ids.set(
      `Barge ${String(at)}`,
      await make(
        'custom_barge',
        {
          [barge('name')]: `Barge ${String(at)}`,
          [barge('berth')]: `Berth ${String(at % 60)}`,
          ...Object.fromEntries(
            // Not all as wide: a page holds now more, now fewer of them.
            WIDE.map((_, n) => [
              barge(`remark_${String(n + 1)}`),
              `${String(at)} `.repeat(10 + ((at * 7 + n) % 25)).trim(),
            ]),
          ),
        },
        { [HARBOUR_LINK]: harbours[at % 2 ? 'Slatequay' : 'Fernmouth']! },
      ),
    );
  });
  const first = ids.get('Barge 1')!;
  await eightAtATime(numbers(crates), (at) =>
    make(
      'custom_barge_lines',
      {
        [`${NS}:field.custom_barge_lines_line_number`]: String(at),
        [`${NS}:field.custom_barge_lines_mark`]: `Crate ${String(at)}`,
        [`${NS}:field.custom_barge_lines_holds`]: 'nails '.repeat(at % 30),
      },
      { [LINE_LINK]: first, [BOUND_FOR]: harbours.Fernmouth! },
    ),
  );
  return { harbours, ids, first };
}

const FULL = 16_000;
/** Every part of an answer, as a model goes on with it. */
export async function toTheEnd(
  read: (more: Bag) => Promise<Bag>,
  limit?: number,
): Promise<Bag[]> {
  const parts: Bag[] = [];
  let cursor: string | undefined;
  do {
    const part = await read({
      ...(limit && { limit }),
      ...(cursor && { cursor }),
    });
    assert.ok(
      JSON.stringify(part).length <= FULL,
      `an answer of ${String(JSON.stringify(part).length)} letters`,
    );
    assert.equal(part.truncated, undefined);
    parts.push(part);
    assert.notEqual(part.nextCursor, cursor ?? null, 'it does not go on');
    cursor = part.nextCursor as string | undefined;
  } while (cursor);
  return parts;
}
