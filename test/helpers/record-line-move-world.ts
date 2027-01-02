/**
 * PICK-2: “move lines to another record” on a real application: as the button does
 * it, and as the blocks say it. What is read for the blocks are the pages of both
 * records and their lines, in their order, and what was made from a line.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { BehaviorRefusal } from '../../packages/canonical-model/src/act-behavior.js';
import {
  lineMovingOf,
  moveLines,
  type LinesMoved,
  type ReadBox,
} from '../../packages/canonical-model/src/record-line-move-behavior.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Row } from './company-rule-fixture.js';
import { id, field, operation, relation } from './config-made-up.js';
import type { ConfigWorld } from './config-world.js';
import { buttonOf } from './record-line-move-designs.js';
import { pressWorld, type Plain, type Typed } from './record-press-world.js';

/** Where ticked lines go: to another record, or into a new one of this name. */
export type Into = { readonly into: string } | { readonly name: string };
export interface PlannedMove {
  readonly code: string;
  readonly value?: string;
  readonly plan?: LinesMoved;
}
export const TYPES = [
  ...['crate', 'crate_lines', 'crate_labels', 'sack', 'sack_lines'],
  ...['note_lines', 'note_labels'],
];

export function lineMoveWorld(at: ConfigWorld, design: Row) {
  const w = pressWorld(at, design);
  const { ids, query, table, over, pageOf, create, invoke } = w;
  const movingOf = (of: string) =>
    lineMovingOf(
      design,
      (design.documentGenerations as Row[]).find(
        ({ operationId }) => operationId === operation(buttonOf(of)),
      ),
    );
  /** A crate or a sack; its buyer is one of the people that there are. */
  const box = (of: string, values: Typed = {}, buyer?: string) =>
    create(
      of,
      {
        name: `A ${of}`,
        ...(of === 'crate' ? { weight: '12.5' } : {}),
        ...values,
      },
      buyer ? { buyer } : {},
    );
  const thing = (of: string, box: string, n: number | string, what = 'Thing') =>
    create(
      `${of}_lines`,
      { line_number: String(n), thing: `${what} ${String(n)}` },
      { parent: box },
    );
  const label = (box: string, n: number | string, of?: string) =>
    create(
      'crate_labels',
      { line_number: String(n), words: `Words ${String(n)}` },
      { parent: box, ...(of ? { thing: of } : {}) },
    );
  const buyer = async (name: string) => {
    const made = randomUUID();
    const said = await invoke(id('operation.party_create'), {
      ...{ recordId: made, relations: {} },
      values: {
        [id('field.party_number')]: `B-${name}`,
        [id('field.party_name')]: name,
      },
    });
    assert.equal(said, 'succeeded', 'buyer');
    return made;
  };
  /** The live lines of a record in one of its tables, in their order. */
  const linesOf = (of: string, recordId: string) =>
    ids(
      `SELECT record_id::text AS id FROM ${table(of)}
        WHERE ${over(`${of}_parent`)} = $1 AND archived_at IS NULL
        ORDER BY ${physicalNameFor('column', field(`${of}_line_number`))}, record_id`,
      recordId,
    );

  /** A record as its page shows it, with its lines; none that opens: undefined. */
  const read = async (
    of: string,
    recordId: string,
  ): Promise<ReadBox | undefined> => {
    const page = await pageOf(of, recordId).catch(() => undefined);
    if (!page) return undefined;
    const tables =
      of === 'crate' ? ['crate_lines', 'crate_labels'] : [`${of}_lines`];
    const highest: Record<string, string | undefined> = {};
    const lines: ReadBox['lines'][number][] = [];
    for (const one of tables) {
      const relationId = relation(`${one}_parent`);
      const number = physicalNameFor('column', field(`${one}_line_number`));
      for (const row of await query<{
        by: string | null;
        made: boolean;
      }>(
        `SELECT l.record_id::text AS id, ${one === 'crate_labels' ? `l.${over('crate_labels_thing')}::text` : 'NULL'} AS by,
                EXISTS (SELECT FROM platform.docgen_raised_records d WHERE d.source_line_id = l.record_id AND d.released_at IS NULL) AS made
           FROM ${table(one)} l WHERE l.${over(`${one}_parent`)} = $1 AND l.archived_at IS NULL
          ORDER BY l.${number}, l.record_id`,
        recordId,
      ))
        lines.push({
          ...{ recordId: row.id, relationId, by: row.by },
          ...{ holds: false, stays: row.made },
        });
      [highest[relationId]] = await ids(
        `SELECT max(${number})::text AS id FROM ${table(one)} WHERE ${over(`${one}_parent`)} = $1`,
        recordId,
      );
    }
    const [kept] = await query<{ company: string; buyer: string | null }>(
      `SELECT record_id::text AS id, legal_entity_id::text AS company,
              ${of === 'crate' ? `${over('crate_buyer')}::text` : 'NULL'} AS buyer FROM ${table(of)} WHERE record_id = $1`,
      recordId,
    );
    return {
      ...{ recordId, company: kept!.company, lines, highest, held: false },
      stage: w.stageOf(page.values),
      values: {
        ...page.values,
        ...(kept!.buyer ? { [relation('crate_buyer')]: kept!.buyer } : {}),
      },
    };
  };
  /** What the blocks say, or their no. */
  const planned = async (
    of: string,
    from: string,
    ticked: readonly string[],
    into: Into,
  ): Promise<PlannedMove> => {
    const there = 'into' in into ? await read(of, into.into) : undefined;
    try {
      const plan = await moveLines(movingOf(of), {
        record: (await read(of, from))!,
        ticked,
        ...('into' in into
          ? { other: { chosen: into.into, ...(there ? { read: there } : {}) } }
          : { name: into.name }),
      });
      return { code: 'succeeded', plan };
    } catch (error) {
      if (!(error instanceof BehaviorRefusal)) throw error;
      return { code: error.code, value: error.value };
    }
  };
  const move = (
    of: string,
    from: string,
    ticked: readonly string[],
    into: Into,
  ) =>
    w.readAndConfirm(
      ...([of, buttonOf(of), from] as const),
      {
        lines: ticked.join(','),
        ...('into' in into ? into : { into: 'new', name: into.name }),
      },
      true,
    );
  return {
    ...w,
    ...{ box, thing, label, buyer, linesOf, planned, move, movingOf, COMPANY },
    rows: () => w.everyRow(TYPES),
    /** The physical names of what a move writes into a line. */
    columns: (of: string) => ({
      parent: over(`${of}_parent`),
      number: physicalNameFor('column', field(`${of}_line_number`)),
    }),
    read: async (of: string, recordId: string): Promise<Plain> =>
      (await read(of, recordId))!.values,
  };
}
