/**
 * PICK-2: “take back what a press made” on a real application, twice: as the
 * button does it, and as the blocks say it, each on a market of its own. What is
 * read for the blocks are pages, lists and the history of records as they are
 * kept, never what the engine works out of them (`press_made`, `press_touched`).
 */
import assert from 'node:assert/strict';

import { BehaviorRefusal } from '../../packages/canonical-model/src/act-behavior.js';
import {
  takeBack,
  takingBackOf,
  type MadeByPress,
  type ReadForTakingBack,
  type TakenBack,
} from '../../packages/canonical-model/src/record-make-undo-behavior.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { Row } from './company-rule-fixture.js';
import { state } from './config-flow.js';
import { entity, field, operation } from './config-made-up.js';
import type { ConfigWorld } from './config-world.js';
import type { UndoWay } from './record-make-undo-designs.js';
import { pressWorld, type Plain, type Typed } from './record-press-world.js';

/** What is done with a made record after the press, by a person. */
export const TOUCHES = [
  ...(['changed', 'signed', 'given a line', 'line changed'] as const),
  ...(['named by a slip', 'copied by its button'] as const),
] as const;
export type Touch = (typeof TOUCHES)[number];
/** A market with its plots and its sellers, before anything is pressed. */
export interface Market {
  readonly plots: number;
  readonly sellers: number;
}
/** All that stands of it: the market itself, and each record that says it is of
 * it, whoever made that, by what they say and not by their IDs. */
export interface Standing {
  readonly market: Plain;
  readonly made: readonly Plain[];
}
export interface Undone {
  readonly said: string;
  readonly code: string;
  /** What the page shows before the yes: each record, and what it holds. */
  readonly shown: readonly (readonly string[])[];
}
export interface PlannedUndo {
  readonly code: string;
  readonly value?: string;
  readonly plan?: TakenBack;
}

const MADE = ['list', 'booth', 'letter', 'key'];
const WHY = 'By mistake';

export function undoWorld(at: ConfigWorld, design: Row) {
  const w = pressWorld(at, design);
  const { ids, query, table, over, pageOf, stageOf, create, does, done } = w;
  const plot = (market: string, n: number) =>
    create(
      'market_lines',
      { line_number: String(n), plot: `Plot ${String(n)}`, side: 'Left' },
      { parent: market },
    );
  const seller = async (market: string, n: number) => {
    const made = await create(
      'seller',
      { name: `Seller ${String(n)}` },
      { market },
    );
    await done('seller', 'seller_action_say_yes', made);
    return made;
  };
  const write = async ({ plots, sellers }: Market) => {
    const market = await create('market', { name: 'A market', town: 'A town' });
    for (let n = 1; n <= plots; n += 1) await plot(market, n);
    for (let n = 1; n <= sellers; n += 1) await seller(market, n);
    return market;
  };
  /** What a way makes of a market, pressed by a person. */
  const press = (way: UndoWay, market: string) =>
    does('market', way.press, market, {
      reviewed: way.undoes === 'action',
    });

  /** The live records of this type that say they are of this market, by name. */
  const madeOf = (local: string, market: string) =>
    ids(
      `SELECT m.record_id::text AS id FROM ${table(local)} m
        WHERE ${
          local === 'letter'
            ? `m.${over('letter_of')} IN (SELECT record_id FROM ${table('seller')} WHERE ${over('seller_market')} = $1)`
            : `m.${over(`${local}_of`)} = $1`
        } AND m.archived_at IS NULL ORDER BY m.${physicalNameFor('column', field(`${local}_name`))},
          m.${physicalNameFor('column', field(`${local}_plot`))}, m.record_id`,
      market,
    );
  const linesOf = (local: string, recordId: string) =>
    ids(
      `SELECT record_id::text AS id FROM ${table(`${local}_lines`)}
        WHERE ${over(`${local}_lines_parent`)} = $1 AND archived_at IS NULL`,
      recordId,
    );
  const standing = async (market: string): Promise<Standing> => {
    const made = await Promise.all(
      MADE.flatMap((local) =>
        madeOf(local, market).then((all) =>
          Promise.all(
            all.map(async (one) => ({
              ...(await pageOf(local, one)).values,
              lines: (await linesOf(local, one)).length,
            })),
          ),
        ),
      ),
    );
    return {
      market: (await pageOf('market', market)).values,
      made: made
        .flat()
        .sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)),
    };
  };
  const everyRow = () =>
    w.everyRow([
      ...['market', 'market_lines', 'seller'],
      ...MADE.flatMap((one) => [one, `${one}_lines`, `slip_${one}`]),
    ]);

  // ---------------------------------------------------- read for the blocks

  interface Kept {
    readonly press: string;
    readonly kind: string;
    readonly type: string;
    readonly action: string;
    readonly from_state: string | null;
    readonly to_state: string | null;
  }
  /** The history of records: what was made and moved together, as it is kept. */
  const together = (press: string) =>
    query<Kept>(
      `SELECT record_id::text AS id, writer_xid::text AS press, kind, record_type AS type,
              action_id AS action, from_state, to_state
         FROM platform.record_creation_occurrences WHERE writer_xid = $1::xid8`,
      press,
    );
  const readPresses = async (way: UndoWay, market: string) => {
    const sources =
      way.undoes === 'buttonForLinked'
        ? await ids(
            `SELECT record_id::text AS id FROM ${table('seller')} WHERE ${over('seller_market')} = $1`,
            market,
          )
        : [market];
    const presses = await ids(
      way.undoes === 'action'
        ? `SELECT DISTINCT writer_xid::text AS id, writer_xid FROM platform.record_creation_occurrences
            WHERE kind = 'transitioned' AND action_id = $1 AND record_id = ANY($2::uuid[]) ORDER BY writer_xid DESC`
        : `SELECT DISTINCT o.writer_xid::text AS id, o.writer_xid FROM platform.docgen_raised_records d
             JOIN platform.record_creation_occurrences o ON o.record_id = d.target_record_id AND o.kind = 'created'
            WHERE d.operation_id = $1 AND d.source_record_id = ANY($2::uuid[]) ORDER BY o.writer_xid DESC`,
      operation(way.press),
      way.undoes === 'action' ? [market] : sources,
    );
    return Promise.all(
      presses.map(async (one) => {
        const kept = await together(one);
        const made = kept.filter(({ kind }) => kind === 'created');
        const own = new Set(made.map(({ id }) => id));
        const moved = kept.find(
          ({ kind, id }) => kind === 'transitioned' && id === market,
        );
        return {
          made: await Promise.all(
            made
              .filter(({ type }) => type === entity(way.made))
              .map(({ id }) => readMade(way.made, id, own)),
          ),
          partOfAnother: way.undoes !== 'action' && moved !== undefined,
          ...(moved
            ? { move: { from: moved.from_state!, to: moved.to_state! } }
            : {}),
        };
      }),
    );
  };
  const readMade = async (
    local: string,
    recordId: string,
    own: ReadonlySet<string>,
  ): Promise<MadeByPress> => {
    const [{ archived } = { archived: true }] = await query<{
      archived: boolean;
    }>(
      `SELECT record_id::text AS id, archived_at IS NOT NULL AS archived FROM ${table(local)} WHERE record_id = $1`,
      recordId,
    );
    const page = await pageOf(local, recordId).catch(() => undefined);
    const stage = page ? stageOf(page.values) : null;
    const lines = await query<{ revision: number }>(
      `SELECT record_id::text AS id, revision::int AS revision FROM ${table(`${local}_lines`)} WHERE ${over(`${local}_lines_parent`)} = $1`,
      recordId,
    );
    const slips = await ids(
      `SELECT record_id::text AS id FROM ${table(`slip_${local}`)} WHERE ${over(`slip_${local}_about`)} = $1 AND archived_at IS NULL`,
      recordId,
    );
    return {
      ...{ entityId: entity(local), recordId, stage, archived },
      opens: page !== undefined,
      since: [
        ...(page && page.revision > 1 ? ['changed'] : []),
        ...(lines.some(({ id }) => !own.has(id)) ? ['lines'] : []),
        ...(lines.some(({ revision }) => revision > 1) ? ['line changed'] : []),
        ...(slips.length ? ['named'] : []),
      ],
    };
  };
  const buttonOf = (way: UndoWay) =>
    takingBackOf(
      design,
      (design.documentGenerations as Row[]).find(
        ({ operationId }) => operationId === operation(way.undo),
      ),
    );
  /** What the blocks say will be done, or their no. */
  const planned = async (
    way: UndoWay,
    market: string,
    reason: string = WHY,
  ): Promise<PlannedUndo> => {
    const read: ReadForTakingBack = {
      record: {
        recordId: market,
        stage: stageOf((await pageOf('market', market)).values),
      },
      presses: () => readPresses(way, market),
      reason,
    };
    try {
      return { code: 'succeeded', plan: await takeBack(buttonOf(way), read) };
    } catch (error) {
      if (!(error instanceof BehaviorRefusal)) throw error;
      return { code: error.code, value: error.value };
    }
  };

  // ------------------------------------------------------------- the button

  /** Read on its page, and then a yes to just that. */
  const undo = async (
    way: UndoWay,
    market: string,
    reason: string = WHY,
  ): Promise<Undone> => {
    const { said, shown } = await w.readAndConfirm('market', way.undo, market, {
      reason,
    });
    return { said, code: said.split(':')[0]!, shown };
  };
  /** The page's rows, out of the plan: what goes, and what is off already. */
  const shownOf = async (way: UndoWay, { records, already }: TakenBack) =>
    (
      await Promise.all(
        [
          ...records.map(({ recordId }) => [recordId, 'nothing'] as const),
          ...already.map((one) => [one, 'is called off already'] as const),
        ].map(async ([id, holds]) => [
          way.made.replace(/^./u, (one) => one.toUpperCase()),
          String(
            (await pageOf(way.made, id)).values[field(`${way.made}_name`)],
          ),
          holds,
        ]),
      )
    ).sort();

  /** What somebody does with a made record, and what is said to it. */
  const touch = async (
    local: string,
    recordId: string,
    how: Touch,
  ): Promise<string> => {
    const made = (type: string, values: Typed, links: Typed) =>
      create(type, values, links).then(() => 'succeeded');
    if (how === 'changed')
      return does(local, `${local}_update`, recordId, {
        values: { town: 'Another town' },
      });
    if (how === 'signed') return does(local, `${local}_action_sign`, recordId);
    if (how === 'given a line')
      return made(
        `${local}_lines`,
        { line_number: '77', plot: 'One more' },
        { parent: recordId },
      );
    if (how === 'line changed') {
      const [line] = await linesOf(local, recordId);
      assert.ok(line, 'it has a line');
      return does(`${local}_lines`, `${local}_lines_update`, line, {
        values: { side: 'Right' },
      });
    }
    if (how === 'named by a slip')
      return made(`slip_${local}`, { name: 'A slip' }, { about: recordId });
    return does(local, `${local}_slip_${local}_generate`, recordId);
  };
  return {
    ...{ write, press, undo, planned, standing, everyRow, touch, shownOf },
    ...{ plot, madeOf, create, buttonOf, does, done },
    off: (local: string) => state(`${local}_off`),
    ...{ be: w.be, another: w.another },
  };
}
