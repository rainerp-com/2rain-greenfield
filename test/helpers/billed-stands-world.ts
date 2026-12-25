/**
 * BILLED-STANDS-1: a day on the repairs and projects of
 * `billed-stands-fixture.ts`, by the operations their pages press.
 */
import {
  AGREED,
  COSTS,
  CREDIT,
  PHASE,
  PHASE_PRICE,
  REPAIR,
} from './billed-stands-fixture.js';
import assert from 'node:assert/strict';

import pg from 'pg';

import { refuseBilledMove } from '../../packages/postgres-provider/src/billed-stands.js';
import { storageOf } from '../../packages/postgres-provider/src/charge-so-far.js';
import { withModuleRuntimeRole } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';

import { COMPANY } from '../agent/agent-world.js';
import { N, entity, relation, type Json } from './proof-names.js';
import { BILL } from './proof2-make-contract.js';
import { day, office, refused } from './proof2-make-deal.js';
import type { MakeWorld } from './proof2-make-open.js';

const { Pool, escapeIdentifier } = pg;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

export async function standsWorld(w: MakeWorld) {
  await w.books();
  const customer = await w.party('Customer A');
  const o = office(w, customer);
  await w.seat('manager', 'Ana');
  /** The time clock runs forward only. */
  let instant = Date.now() - 10 * 86_400_000;
  const at = (moment: number) =>
    w.pool.query(
      `CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT '${new Date(moment).toISOString()}'::timestamptz $$`,
    );

  /** A repair with its costs, each "Sold at", and an agreed price if any. */
  const repair = async (
    name: string,
    costs: readonly string[],
    agreed?: string,
    links: Readonly<Record<string, string>> = {},
  ) => {
    const id = await w.create(
      REPAIR,
      { name, currency: 'CAD', hour_price: '64' },
      { customer, ...links },
    );
    for (const [k, sold_at] of costs.entries())
      await w.create(
        COSTS,
        { line_number: String(k + 1), work: `Cost ${String(k + 1)}`, sold_at },
        { parent: id },
      );
    const line =
      agreed === undefined
        ? undefined
        : await w.create(
            AGREED,
            { line_number: '1', work: 'Agreed price', agreed },
            { parent: id },
          );
    return { id, line };
  };
  const go = (id: string, action: string) =>
    refused(w.move(REPAIR, id, action));
  const press = async (id: string, button: string, more: Json = {}) =>
    (
      await w.press(`${REPAIR}_${button}_generate`, {
        ...(await w.onRecord(REPAIR, id)),
        ...more,
      })
    ).capabilityResult as {
      documentId: string;
      notes?: readonly string[];
    };
  const billCosts = (id: string) => press(id, 'bill');
  const billTime = (id: string) => press(id, 'bill_time');
  const billAgreed = (
    one: { id: string; line?: string | undefined },
    upTo: string,
  ) =>
    press(one.id, 'bill_from_repairs_agreed_price', {
      shares: [{ lineId: one.line!, upTo }],
    });
  const clocked = async (id: string, minutes: number) => {
    await at(instant);
    const { entryId, revision } = (
      await w.press(`${REPAIR}_clock_in`, { recordId: id })
    ).capabilityResult as { entryId: string; revision: number };
    await at((instant += minutes * 60_000));
    await w.press(`${REPAIR}_clock_out`, {
      recordId: id,
      arguments: { entryId, entryRevision: revision },
    });
    instant += 60_000;
  };
  const number = async (bill: string) =>
    String(await w.value(BILL, bill, 'number'));
  /** Void, and the sentence of its refusal, as the page shows it. */
  const voidSaid = async (bill: string) =>
    w.press(`${BILL}_action_void`, await w.onRecord(BILL, bill, {})).then(
      () => 'done',
      (error: Error & { sentence?: string }) => error.sentence ?? error.message,
    );
  const effectOf = (type: string, action: string) =>
    (
      w.authored.stateMachines as {
        entity: { targetId: string };
        transitions: {
          transitionId: string;
          fromState: { targetId: string };
          toState: { targetId: string };
        }[];
      }[]
    )
      .filter((one) => one.entity.targetId === entity(type))
      .flatMap((one) => one.transitions)
      .find(({ transitionId }) => transitionId.endsWith(`_${action}`))!;
  /** What the page asks before this move. */
  const rest = (type: string, id: string, action: string) =>
    w.app.runtime.entry.run(manager, (view) => {
      const { fromState, toState } = effectOf(type, action);
      return w.app.runtime.unbilledLines.rest(
        view,
        COMPANY,
        { entityId: entity(type), recordId: id },
        { from: fromState.targetId, to: toState.targetId, cancels: false },
      );
    });
  /** What a person, the assistant and an approver read before this move. */
  const warned = (type: string, id: string, action: string) =>
    w.app.runtime.entry.run(manager, (view) =>
      w.app.runtime.operationGateway.previewMoveWarnings(
        view,
        `${N}operation.${type}_action_${action}`,
        id,
        COMPANY,
      ),
    );
  /** The buttons whose lines are still on a draft of this record. */
  const drafted = async (type: string, id: string) =>
    (
      await w.app.runtime.entry.run(manager, (view) =>
        w.app.runtime.unbilledLines.drafted(view, COMPANY, {
          entityId: entity(type),
          recordId: id,
        }),
      )
    ).map((one) => one.slice(one.indexOf(type) + type.length + 1));
  /** A phase in work at an agreed price, billed up to a percent and issued. */
  const phase = async (name: string, agreed: string, upTo: string) => {
    const id = await w.create(PHASE, { name, currency: 'CAD' }, { customer });
    const line = await w.create(
      PHASE_PRICE,
      { line_number: '1', work: name, agreed },
      { parent: id },
    );
    await w.move(PHASE, id, 'start');
    const { documentId } = (
      await w.press(`${PHASE}_bill_generate`, {
        ...(await w.onRecord(PHASE, id)),
        shares: [{ lineId: line, upTo }],
      })
    ).capabilityResult as { documentId: string };
    await o.issue(documentId);
    return { id, bill: documentId };
  };
  /** The move with the answer a page sends along with the yes. */
  const closed = async (
    type: string,
    id: string,
    action: string,
    yes: { readonly seen: string; readonly reason: string },
    channel: 'UI' | 'AGENT' = 'UI',
  ) =>
    w.world.invoke(
      `${type}_action_${action}`,
      { ...(await w.onRecord(type, id)), billedRest: yes } as never,
      { channel } as never,
    );
  /** What the record's own history keeps of it. */
  const keptRest = async (id: string) =>
    (
      await w.pool.query<{ kept: string }>(
        `SELECT c#>>'{newState,value}' AS kept
           FROM platform.trust_business_change_documents d
          CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
          WHERE d.record_id=$1 AND c->>'fieldId'='billedRest'`,
        [id],
      )
    ).rows.map(({ kept }) => JSON.parse(kept) as unknown);
  /** Issued and void, its lines never to be billed again: their claims are not
   * released (MONEY-ASKS-1 leaves them so). Written as it stands then: the
   * trigger lets no claim come back, so it is set aside for this. */
  const voidedForGood = async (bill: string) => {
    await o.issue(bill);
    assert.equal(await voidSaid(bill), 'done');
    const client = await w.pool.connect();
    try {
      await client.query('SET session_replication_role = replica');
      const kept = await client.query(
        'UPDATE platform.open_item_supplied_lines SET released_at=NULL WHERE item_id=$1',
        [bill],
      );
      assert.ok(kept.rowCount, 'no claim was kept');
    } finally {
      await client.query('SET session_replication_role = origin');
      client.release();
    }
  };
  /** Takes the right to read a type away from everybody; gives it back. */
  const withoutRead = async (type: string, run: () => Promise<void>) => {
    const { rows } = await w.pool.query<Record<string, unknown>>(
      'DELETE FROM platform.current_policy_permission_grants WHERE permission_id=$1 RETURNING *',
      [`${N}permission.${type}_read`],
    );
    if (!rows.length) throw new Error(`${type} had no right to take away`);
    try {
      await run();
    } finally {
      for (const grant of rows)
        await w.pool.query(
          `INSERT INTO platform.current_policy_permission_grants
           SELECT * FROM jsonb_populate_record(NULL::platform.current_policy_permission_grants, $1)`,
          [JSON.stringify(grant)],
        );
    }
  };
  /** What the writer of a link answers before it writes: Customize makes no
   * action that sets a link later, a hand-written design may have one. */
  const relinkSaid = (
    type: string,
    recordId: string,
    link: string,
    target: string | null,
  ) =>
    w.app.runtime.entry.run(manager, async (view) => {
      const { host, port, database } = w.pool.options;
      const own = new Pool({
        host,
        port,
        database,
        user: 'north_star_runtime',
      });
      try {
        const storage = await storageOf(own, view);
        const said = await withTrustedRequestTransaction(
          own,
          trustedContextForRequestRuntimeView(view),
          (client) =>
            withModuleRuntimeRole(client, () =>
              refuseBilledMove(
                { client, storage, view, company: COMPANY },
                {
                  effectKind: 'setRelationEffect',
                  entityId: entity(type),
                  recordId,
                  label: 'Move',
                  move: undefined,
                  links: { [relation(`${type}_${link}`)]: target },
                  rest: null,
                },
                {
                  company: () => Promise.resolve(COMPANY),
                  mayOpen: () => Promise.resolve(true),
                },
              ),
            ),
        );
        return said && 'refused' in said ? said.refused : 'done';
      } finally {
        await own.end();
      }
    });
  /** The table a type is stored in. */
  const tableOf = async (type: string) => {
    const { rows } = await w.pool.query<{ name: string }>(
      `SELECT DISTINCT e->>'physicalTableName' AS name
         FROM platform.release_artifact_blobs blob
        CROSS JOIN LATERAL jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') e
        WHERE blob.artifact_kind = 'projectionChunk' AND e->>'entityId' = $1
          AND e ? 'physicalTableName'`,
      [entity(type)],
    );
    return `north_star_module.${escapeIdentifier(rows[0]!.name)}`;
  };
  /** A credit note for one line of a bill, issued. */
  const credit = async (bill: string, amount: string) => {
    const [line] = await w.linesOf(`${BILL}_lines`, bill);
    const id = await w.create(
      CREDIT,
      { name: 'Credit', currency: 'CAD', document_date: day() },
      { customer, invoice: bill },
    );
    await w.create(
      `${CREDIT}_lines`,
      { line_number: '1', item: 'Back', amount },
      { parent: id, invoice_line: line!.recordId },
    );
    await o.posted(`${CREDIT}_action_issue`, id);
    return id;
  };
  return {
    ...o,
    customer,
    repair,
    go,
    billCosts,
    billTime,
    billAgreed,
    clocked,
    number,
    credit,
    voidSaid,
    tableOf,
    relinkSaid,
    voidedForGood,
    withoutRead,
    rest,
    warned,
    drafted,
    phase,
    closed,
    keptRest,
  };
}
export type StandsWorld = Awaited<ReturnType<typeof standsWorld>>;
