/**
 * PARTS-BY-SECTION-1: the workshop of PROOF-2 whose work orders and sections
 * belong to a project, and whose part lines name a section. Every step is a
 * change of Customize; nothing of it is known to the program.
 */
import assert from 'node:assert/strict';

import type { PoolClient } from 'pg';

import { COMPANY } from '../agent/agent-world.js';
import { declareCostPlanChoice } from './parts-by-section-choice.js';
import {
  BUILD_STEPS,
  JOB,
  OUTSIDE,
  PART,
  SECTION,
} from './proof2-make-build.js';
import type { Workshop } from './proof2-make-world.js';
import { N, entity, relation } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const PROJECT = 'custom_projects';
export const SECTION_STEPS: readonly Step[] = [
  ...BUILD_STEPS,
  {
    name: 'A project holds work orders and sections',
    draft: () =>
      set([
        recordType('Projects', [
          { label: 'Name', type: 'text', required: true },
        ]),
        { kind: 'declareJournalCostObject', entityId: entity(PROJECT) },
        link(entity(JOB), 'Project', entity(PROJECT), false),
        link(entity(SECTION), 'Project', entity(PROJECT), false),
        link(entity(PART), 'For section', entity(SECTION), false),
      ]),
  },
  {
    name: 'The parts of a line count for its section',
    draft: (authored) => declareCostPlanChoice(authored, entity(JOB)),
  },
];

export const MOVE_LINE = `${PART}_set_for_section`;
export const MOVE_SECTION = `${SECTION}_set_project`;
/**
 * Design data no change kind writes yet (LINK-SET-LATER, S3): the link of a
 * saved line, or of a saved section, is set by its own action.
 */
export function withLinksSetLater(authored: Record<string, unknown>) {
  const operations = authored.operations as Record<string, unknown>[];
  for (const [type, operation, to] of [
    [PART, MOVE_LINE, `${PART}_for_section`],
    [SECTION, MOVE_SECTION, `${SECTION}_project`],
  ] as const) {
    const update = operations.find(
      (o) => o.operationId === `${N}operation.${type}_update`,
    )!;
    operations.push({
      ...update,
      operationId: `${N}operation.${operation}`,
      label: 'Set the link',
      confirmation: 'humanRequired',
      effect: {
        ...(update.effect as object),
        kind: 'setRelationEffect',
        relationId: relation(to),
      },
    });
  }
}

/** What the tests read and press of sections. */
export function sectionWorld(w: Workshop) {
  const project = (name: string) => w.create(PROJECT, { name });
  const section = (name: string, of: string) =>
    w.create(SECTION, { name }, { project: of });
  const line = (
    job: string,
    n: number,
    product: string,
    needed: string,
    of?: string,
  ) =>
    w.create(
      PART,
      { line_number: String(n), description: 'Part', needed, charge: '0' },
      { parent: job, product, ...(of && { for_section: of }) },
    );
  const partsFor = async (type: string, id: string) => {
    const { partsFor: read } = await w.world.read(type, id);
    assert.ok(read?.status === 'available', JSON.stringify(read));
    assert.equal(read.waiting, 0);
    return read;
  };
  /** The sums, by currency. */
  const parts = async (type: string, id: string) =>
    (await partsFor(type, id)).totals.map((one) => one.amount);
  /** Each section with its amount. */
  const on = async (type: string, id: string) =>
    (await partsFor(type, id)).parts.map(
      (one) => `${String(one.name)} ${one.amount}`,
    );
  const months = async (id: string) =>
    (await partsFor(SECTION, id)).months.map(
      (one) => `${one.month} ${one.amount}`,
    );
  const sectionOf = async (id: string) => {
    const { rows } = await w.pool.query<{ part: string | null }>(
      'SELECT part_id::text AS part FROM platform.line_cost_places WHERE line_id=$1 ORDER BY position DESC LIMIT 1',
      [id],
    );
    assert.equal(rows.length, 1, 'where a line stands is not kept');
    return rows[0]!.part;
  };
  /** As the signed-in person, in the database. */
  const scoped = async <T>(
    run: (db: PoolClient, release: string) => Promise<T>,
  ) => {
    const db = await w.pool.connect();
    try {
      await db.query('BEGIN');
      const { rows } = await db.query<{ release: string; who: string }>(
        `SELECT (SELECT release_id::text FROM platform.active_release_pointers LIMIT 1) AS release,
            (SELECT principal_id::text FROM platform.staff_record_links LIMIT 1) AS who`,
      );
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [w.scope[0], w.scope[1], rows[0]!.who],
      );
      const result = await run(db, rows[0]!.release);
      await db.query('COMMIT');
      return result;
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  };
  /** "Add cost to stock": an amount of an issued bill onto received goods. */
  const addCost = (bill: string, amount: string, receipt: string) =>
    scoped(async (db, release) => {
      const { rows } = await db.query<{ id: string }>(
        'SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
        [receipt],
      );
      const of = [
        release,
        COMPANY,
        entity(OUTSIDE),
        bill,
        JSON.stringify({ amount, split: 'quantity', receipts: rows[0]!.id }),
      ];
      const { rows: planned } = await db.query<{ digest: string }>(
        "SELECT north_star_internal.stock_cost_plan($1,$2,$3,$4,$5)->>'digest' AS digest",
        of,
      );
      const { rows: done } = await db.query<{ id: string }>(
        "SELECT north_star_internal.stock_cost_add($1,'test:operation.add',$2,$3,$4,$5,$6,gen_random_uuid())->>'id' AS id",
        [...of, planned[0]!.digest],
      );
      return done[0]!.id;
    });
  /** That cost taken out again. */
  const undoCost = (bill: string, addition: string) =>
    scoped(async (db, release) => {
      const { rows } = await db.query<{ digest: string }>(
        "SELECT north_star_internal.stock_cost_undo_plan($1,$2,$3,$4)->>'digest' AS digest",
        [COMPANY, entity(OUTSIDE), bill, addition],
      );
      await db.query(
        "SELECT north_star_internal.stock_cost_undo($1,'test:operation.undo',$2,$3,$4,$5,$6,gen_random_uuid())",
        [release, COMPANY, entity(OUTSIDE), bill, addition, rows[0]!.digest],
      );
    });
  return {
    project,
    section,
    line,
    parts,
    on,
    months,
    sectionOf,
    scoped,
    addCost,
    undoCost,
  };
}
