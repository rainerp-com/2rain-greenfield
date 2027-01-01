// postgres-suite: postgres-954 (estimate 250 s)
/**
 * CHANGE-JOIN-1 (READ-CHANGE-MUST): an older record that is asked for its link in
 * an edit can be given it by whoever edits it; and what a go-live only tried does
 * not come back from the archive without what every record has. On a record type
 * that no code names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { entity, id, type Json } from '../helpers/record-follows-fixture.js';
import { field, oneCompany, ZORBLE } from '../helpers/taken-back-world.js';

const SHELF = id('relation', 'zorble_shelf');
const LINK: Json = {
  kind: 'addLink',
  entity: ZORBLE,
  label: 'Shelf',
  target: entity('shelf'),
  required: true,
  olderRecords: 'whenEdited',
};
const LATER: Json = {
  kind: 'declareLinkLater',
  entity: ZORBLE,
  links: [SHELF],
  change: 'yes',
};

test('an older record is asked for its link, and is given it', () =>
  oneCompany('older-asked-link', async (a) => {
    await a.makeZorbles();
    await a.ship(
      {
        kind: 'addRecordType',
        label: 'Shelf',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      'shelves',
    );
    const old = await a.add({ name: 'Old' });
    const shelf = await a.add({ name: 'Left' }, 'shelf');
    // Alone nobody could choose it, so nobody could edit the record any more.
    assert.match(
      await a.draft(LINK),
      /“Shelf” of Zorble cannot be asked of an older record when it is edited/u,
    );
    await a.ship(
      { kind: 'changeSet', patches: [LINK, LATER] },
      'a link that may be chosen later and is asked',
    );
    assert.match(
      await a.edit(old, { name: 'x' }),
      /“Shelf” must be chosen now\. Choose it first/u,
    );
    const { runtime } = a.world;
    const operationId = 'northstar.app:operation.custom_zorble_set_shelf';
    const input = {
      recordId: old,
      expectedRevision: (await a.read(old)).revision,
      target: shelf,
    } as never;
    const done = await runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) =>
        runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: 'northstar.semantic-operation-request/v1',
            operationId,
            input,
            idempotencyKey: randomUUID(),
            confirmationGrant:
              runtime.operationMediation.issueConfirmationGrant(
                view,
                operationId,
                input,
              ),
          },
          runtime.operationMediation.issueInvocation(view, 'UI', COMPANY),
        ),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    assert.equal(await a.edit(old, { name: 'y' }), 'saved');
    assert.match(
      await a.draft({ ...LATER, change: 'no' }),
      /cannot be asked of an older record when it is edited/u,
      'the way to choose it is taken off while it is asked',
    );
  }));

test('what every record has is asked of one that comes back', () =>
  oneCompany('older-asked-back', async (a, admin) => {
    await a.makeZorbles();
    await a.ship(field('Note'), 'a free box');
    const mine = await a.add({ name: 'Mine', note: 'has it' });
    assert.equal(await a.archive(mine), 'saved');
    const { activeChain } = await a.service.status();
    const { patchId } = activeChain.findLast(({ displayLabel }) =>
      String(displayLabel).includes('Note'),
    )!;
    await a.ship(
      {
        kind: 'declareLiveChange',
        of: patchId,
        instead: field('Note', { required: true }),
        old: 'every',
      },
      'every record has it',
    );
    const table = `north_star_module.${await a.table(admin)}`;
    const restore = async (recordId: string, revision: number) =>
      a.invoke('custom_zorble_restore', {
        recordId,
        expectedRevision: revision,
      });
    const { rows } = await admin.query<{ record_id: string; revision: string }>(
      `SELECT record_id, revision FROM ${table}
        WHERE archived_at IS NOT NULL AND ${a.column('note')} IS NULL`,
    );
    assert.ok(rows.length, 'no go-live left a record it tried');
    assert.match(
      await restore(rows[0]!.record_id, Number(rows[0]!.revision)),
      /Every record has “Note” now, and this one has nothing in it/u,
      'a live record lacks what every record has',
    );
    const has = await admin.query<{ revision: string }>(
      `SELECT revision FROM ${table} WHERE record_id = $1`,
      [mine],
    );
    assert.equal(await restore(mine, Number(has.rows[0]!.revision)), 'saved');
  }));
