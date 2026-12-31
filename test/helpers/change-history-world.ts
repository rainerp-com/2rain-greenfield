/** HISTORY-1: the served application over change-history-fixture's types. */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import type { RecordChanges } from '../../packages/canonical-model/src/change-history.js';
import { displayFieldValue } from '../../apps/web/src/field-value-format.js';
import { changeWords } from '../../apps/web/src/record-changes.js';
import { historyRelease, NS } from './change-history-fixture.js';
import { rolesOf } from './item-cost-people.js';
import { withOrderEntryFixture } from './order-entry-fixture.js';

type Fixture = Parameters<Parameters<typeof withOrderEntryFixture>[0]>[0];
export type Actor = 'buyer' | 'manager';
export interface Stored {
  readonly recordId: string;
  readonly revision: number;
}
export const PEOPLE = { buyer: 'Anna Example', manager: 'Ben Example' };

export async function withHistoryWorld(
  run: (
    w: Awaited<ReturnType<typeof worldOf>> & { readonly f: Fixture },
  ) => Promise<void>,
  release = historyRelease(),
  models?: Parameters<typeof withOrderEntryFixture>[7],
  formFill?: Parameters<typeof withOrderEntryFixture>[8],
) {
  await withOrderEntryFixture(
    async (f) => run({ f, ...(await worldOf(f)) }),
    'demo',
    0,
    0,
    release,
    false,
    undefined,
    models,
    formFill,
  );
}

async function worldOf(f: Fixture) {
  const { app, pool } = f;
  const { tenantId, environmentId } = app.runtime.identity;
  const as = <T>(
    actor: Actor,
    read: Parameters<typeof app.runtime.entry.run<T>>[1],
  ) =>
    app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      read,
    );
  const principals = {
    buyer: await as('buyer', (view) => view.principalId),
    manager: await as('manager', (view) => view.principalId),
  };
  // The demo's people have no sign-in, so no name; these two get one.
  for (const actor of ['buyer', 'manager'] as const)
    await pool.query(
      `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES($1,$2,$3,$4,$5,'attended','active')`,
      [
        tenantId,
        environmentId,
        principals[actor],
        randomBytes(32),
        PEOPLE[actor],
      ],
    );
  const named = (type: string, kind: string, values: object) =>
    Object.fromEntries(
      Object.entries(values).map(([name, value]) => [
        `${NS}:${kind}.${type}_${name}`,
        value as string,
      ]),
    );
  const done = (result: Awaited<ReturnType<Fixture['invoke']>>): Stored => {
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result.readBack!;
  };
  const read = (
    entityId: string,
    recordId: string,
    actor: Actor = 'manager',
    company: string | null = f.scope,
    all = false,
  ) =>
    as(actor, async (view) => {
      const found = await app.runtime.recordChanges(
        view,
        company,
        { entityId, recordId },
        all,
      );
      return {
        found,
        words:
          found === null || found === 'withheld'
            ? null
            : changeWords(view as never, found, displayFieldValue),
      };
    });
  return {
    as,
    principals,
    read,
    /** The five cells of every row, without the time. */
    rows: async (...ask: Parameters<typeof read>) => {
      const { found, words } = await read(...ask);
      assert.ok(words, JSON.stringify(found));
      return {
        found: found as RecordChanges,
        notes: words.notes,
        cells: words.rows.map(({ cells }) => cells.slice(1)),
        when: words.rows.map(({ cells }) => cells[0]),
      };
    },
    add: async (
      type: string,
      values: object,
      links: object = {},
      actor: Actor = 'buyer',
    ) =>
      done(
        await f.invoke(
          `${type}_create`,
          {
            recordId: randomUUID(),
            legalEntityId: f.scope,
            values: named(type, 'field', values),
            relations: named(type, 'relation', links),
          },
          randomUUID(),
          actor,
        ),
      ),
    edit: async (type: string, at: Stored, values: object, actor: Actor) =>
      done(
        await f.invoke(
          `${type}_update`,
          {
            recordId: at.recordId,
            expectedRevision: at.revision,
            patch: named(type, 'field', values),
          },
          randomUUID(),
          actor,
        ),
      ),
    archive: async (type: string, at: Stored, actor: Actor) =>
      done(
        await f.invoke(
          `${type}_archive`,
          { recordId: at.recordId, expectedRevision: at.revision },
          randomUUID(),
          actor,
        ),
      ),
    restore: async (type: string, at: Stored, actor: Actor) =>
      done(
        await f.invoke(
          `${type}_restore`,
          { recordId: at.recordId, expectedRevision: at.revision },
          randomUUID(),
          actor,
        ),
      ),
    /** What a stored change says of its day; documents themselves never change. */
    onDays: async (recordId: string, days: readonly string[]) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          'ALTER TABLE platform.trust_business_change_documents DISABLE RULE trust_business_change_documents_reject_update',
        );
        for (const [index, day] of days.entries())
          await client.query(
            `UPDATE platform.trust_business_change_documents SET recorded_at=$3
              WHERE record_id=$1 AND revision=$2`,
            [recordId, index + 1, day],
          );
        await client.query(
          'ALTER TABLE platform.trust_business_change_documents ENABLE RULE trust_business_change_documents_reject_update',
        );
        await client.query('COMMIT');
      } finally {
        client.release();
      }
    },
    /** Gives one person exactly these rights; see rolesOf. */
    rolesFor: (actor: Actor) =>
      rolesOf(pool, app.runtime.identity, principals[actor]),
  };
}
