/**
 * PARTS-BY-SECTION-1: the workshop of PROOF-2 whose work orders and sections
 * belong to a project, and whose part lines name a section. Every step is a
 * change of Customize; nothing of it is known to the program.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { PoolClient } from 'pg';

import { COMPANY } from '../agent/agent-world.js';
import { PROJECT } from './parts-by-section-steps.js';
import { OUTSIDE, PART, SECTION } from './proof2-make-build.js';
import type { Workshop } from './proof2-make-world.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { STEP_CATALOG } from '../../packages/canonical-model/src/step-catalog.js';
import type {
  StepAnswer,
  StepValue,
} from '../../packages/postgres-provider/src/step-engines.js';
import { engineGateway, N, partOf, placedButton } from './engine-press.js';
import { entity } from './proof-names.js';

export {
  PROJECT,
  SECTION_BILL_STEPS,
  SECTION_PRICE,
  SECTION_STEPS,
} from './parts-by-section-steps.js';

const { button } = STEP_CATALOG.moveLine;
const REFUSALS = typeof button === 'string' ? {} : button.refusals;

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
  /**
   * The link of a saved line set to none, or of a section to another project,
   * with what the writer asks before and after it (`line-cost-for.ts`). No page
   * does either: a line only goes to another section (`moveLine`).
   */
  const set = (
    what: 'line' | 'section',
    id: string,
    to: string | null,
  ): Promise<void> =>
    scoped(async (db, release) => {
      const type = entity(what === 'line' ? PART : SECTION);
      const { rows } = await db.query<Record<string, string>>(
        'SELECT * FROM north_star_internal.line_cost_rules($1)',
        [release],
      );
      const [table, column] =
        what === 'line'
          ? [rows[0]!.line_tab, rows[0]!.line_part]
          : [rows[0]!.part_tab, rows[0]!.part_above];
      const place = () =>
        what === 'line' &&
        db.query('SELECT north_star_internal.line_cost_place($1,$2,$3)', [
          release,
          type,
          id,
        ]);
      await place();
      await db.query(
        `UPDATE north_star_module."${table!}" SET "${column!}"=$2 WHERE record_id=$1`,
        [id, to],
      );
      const { rows: after } = await db.query<{ stray: unknown }>(
        'SELECT north_star_internal.line_cost_stray($1,$2,$3) AS stray',
        [release, type, id],
      );
      if (after[0]!.stray)
        throw new Error(`stray ${JSON.stringify(after[0]!.stray)}`);
      await place();
    });
  const gateway = engineGateway(w.app.runtime);
  const asManager = <T>(run: (view: RequestRuntimeView) => Promise<T>) =>
    w.app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      run,
    );
  const press = (lineId: string) => ({
    surfaceId: `${N}surface.${PART}_detail`,
    actionId: placedButton('moveLine', PART, 'detail'),
    company: COMPANY,
    recordId: lineId,
    rowId: null,
  });
  const told = (value: StepValue) => (typeof value === 'string' ? null : value);
  /** The answer's words read back as what they are about. */
  const readBack = (answer: StepAnswer | null) => {
    if (answer?.kind === 'refused') {
      const { reason, sentence } = answer;
      return {
        kind: 'refused' as const,
        reason,
        ...(sentence !== REFUSALS[reason] && {
          sentence,
        }),
      };
    }
    if (answer?.kind === 'ask') {
      const [to] = answer.asks;
      assert.ok(to && to.type === 'choice');
      return { kind: 'choose' as const, choices: to.choices! };
    }
    if (answer?.kind === 'done')
      return { kind: 'moved' as const, says: answer.says };
    assert.ok(answer?.kind === 'review', JSON.stringify(answer));
    const [change] = partOf(answer, 'changes').rows;
    const { sentences } = partOf(answer, 'follows');
    const [cost] = sentences;
    const day = /counts from (.+? \d{4})\./u.exec(sentences.join(' '))![1]!;
    return {
      kind: 'preview' as const,
      from: told(change!.now),
      to: told(change!.becomes)!,
      day: new Date(`${day} UTC`).toISOString().slice(0, 10),
      cost: cost!.includes('not shown to you')
        ? null
        : [...cost!.matchAll(/([A-Z]{3}) ([\d.]+\d)/gu)].map((one) => ({
            currency: one[1]!,
            amount: one[2]!,
          })),
      confirmation: { digest: answer.digest, proof: answer.proof },
    };
  };
  /** What the button of the line shows. */
  const lookAt = async (lineId: string, to: string | null) =>
    readBack(
      await asManager((view) =>
        gateway.read(view, press(lineId), to === null ? null : { to }),
      ),
    );
  /** The yes to what was shown. */
  const agree = async (
    lineId: string,
    to: string,
    seen: { readonly digest: string; readonly proof: string | null },
  ) =>
    readBack(
      await asManager((view) =>
        gateway.agree(view, press(lineId), { to }, seen),
      ),
    );
  /** Looked at and agreed to; what was shown. */
  const moveLine = async (lineId: string, to: string) => {
    const seen = await lookAt(lineId, to);
    assert.ok(seen.kind === 'preview', JSON.stringify(seen));
    const done = await agree(lineId, to, seen.confirmation);
    assert.equal(done.kind, 'moved', JSON.stringify(done));
    return seen;
  };
  return {
    lookAt,
    agree,
    moveLine,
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
    set,
  };
}
