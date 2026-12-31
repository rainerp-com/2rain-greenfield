// postgres-suite: postgres-964 (estimate 300 s)
/**
 * CHANGE-ACT: an action that is live asks for a link of its record, and may
 * demand it. The link and the action are one commit, by the link's own
 * operation; it fills in an empty link and never points a filled one elsewhere.
 * On record types that no code names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  id,
  type Json,
  link,
  type,
} from '../helpers/record-follows-fixture.js';
import { oneCompany, ZORBLE } from '../helpers/taken-back-world.js';

const KEEPER = id('relation', 'zorble_keeper');
const NOTE = id('field', 'zorble_note');
const asking = (asks: string[], mustFill?: string[]): Json => ({
  kind: 'extendLifecycle',
  entity: ZORBLE,
  states: [],
  transitions: [],
  asking: [{ action: 'Close', asks, ...(mustFill && { mustFill }) }],
});

test(
  'a live action asks for a link, demands it, and sets it with itself or not at all',
  { timeout: 1_200_000 },
  () =>
    oneCompany('action-asks-links', async (a, admin) => {
      await a.makeZorbles();
      await a.ship(
        {
          kind: 'changeSet',
          patches: [
            type('Quib', []),
            link('zorble', 'Keeper', 'quib'),
            {
              kind: 'addField',
              entity: ZORBLE,
              field: { label: 'Note', type: 'text' },
            },
          ],
        },
        'another type and a link to it',
      );
      const [ada, bo] = [
        await a.add({ name: 'Ada' }, 'quib'),
        await a.add({ name: 'Bo' }, 'quib'),
      ];
      const old = await a.add({ name: 'Old' });
      // A link that may not change on a saved record is not asked for.
      assert.match(
        await a.draft(asking([KEEPER], [KEEPER])),
        /“Keeper” once that link may be filled in on a saved record/u,
      );
      await a.ship(
        {
          kind: 'declareLinkLater',
          entity: ZORBLE,
          links: [KEEPER],
          change: 'yes',
        },
        'the link may change later',
      );
      await a.ship(asking([KEEPER, NOTE], [KEEPER]), 'it asks for the link');

      const press = async (
        recordId: string,
        values: Record<string, string>,
        idempotencyKey: string = randomUUID(),
        revision?: number,
      ) =>
        a.world
          .invoke(
            'custom_zorble_action_close',
            {
              recordId,
              expectedRevision: revision ?? (await a.read(recordId)).revision,
              ...(Object.keys(values).length && { arguments: values }),
            },
            { idempotencyKey },
          )
          .then(
            ({ outcome }) => String(outcome),
            (error: unknown) => {
              const said: string[] = [];
              for (
                let one = error as (Error & { code?: unknown }) | undefined;
                one;
                one = one.cause as typeof one
              )
                said.push(`${String(one.code ?? '')} ${one.message}`);
              return said.join(' < ');
            },
          );
      const changes = async (recordId: string) =>
        (
          await admin.query<{ field: string }>(
            `SELECT c->>'fieldId' AS field FROM platform.trust_business_change_documents d
               CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
              WHERE d.record_id=$1`,
            [recordId],
          )
        ).rows.map(({ field }) => field);

      const without = await press(old, { [NOTE]: 'x' });
      assert.match(without, /“Keeper” of Old has to be filled in/u);
      assert.equal((await a.read(old)).revision, 1);
      // A record that is not there, or of another type.
      for (const wrong of [randomUUID(), old]) {
        assert.notEqual(await press(old, { [KEEPER]: wrong }), 'succeeded');
        assert.equal((await a.read(old)).revision, 1);
      }
      // What refuses the action takes the link back with it.
      assert.notEqual(
        await press(old, { [KEEPER]: ada, [NOTE]: 'x'.repeat(400) }),
        'succeeded',
      );
      assert.equal((await a.read(old)).revision, 1, 'half a press stayed');
      const key = randomUUID();
      assert.equal(
        await press(old, { [KEEPER]: ada, [NOTE]: 'said' }, key),
        'succeeded',
      );
      const now = await a.read(old);
      assert.equal(now.values[NOTE], 'said');
      const written = await changes(old);
      assert.ok(
        written.some((one) => one.includes('zorble_keeper')),
        `the link has no line of history: ${written.join(', ')}`,
      );
      // The same request once more does nothing more.
      assert.equal(
        await press(old, { [KEEPER]: ada, [NOTE]: 'said' }, key, 1),
        'succeeded',
      );
      assert.equal((await a.read(old)).revision, now.revision);

      // One that is there counts; it is never pointed elsewhere.
      const linked = async (name: string, to: string) => {
        const recordId = randomUUID();
        const made = await a.world.invoke('custom_zorble_create', {
          recordId,
          legalEntityId: COMPANY,
          values: { [id('field', 'zorble_name')]: name },
          relations: { [KEEPER]: to },
        });
        assert.equal(made.outcome, 'succeeded');
        return recordId;
      };
      const had = await linked('Had', ada);
      assert.match(
        await press(had, { [KEEPER]: bo }),
        /“Keeper” of this record names another one already/u,
      );
      assert.equal((await a.read(had)).revision, 1);
      assert.equal(await press(had, { [KEEPER]: ada }), 'succeeded');
      const bare = await linked('Bare', bo);
      assert.equal(await press(bare, {}), 'succeeded');

      // It may stay empty now; and then it is asked for no more.
      await a.ship(asking([KEEPER]), 'the link may stay empty');
      const free = await a.add({ name: 'Free' });
      assert.equal(await press(free, {}), 'succeeded');
      const filled = await a.add({ name: 'Filled' });
      assert.equal(await press(filled, { [KEEPER]: bo }), 'succeeded');
      assert.match(
        await a.draft({
          kind: 'requireApproval',
          entity: ZORBLE,
          action: 'Close',
        }),
        /yes/u,
      );
      await a.ship(asking([]), 'nothing is asked for');
      const last = await a.add({ name: 'Last' });
      assert.notEqual(await press(last, { [KEEPER]: bo }), 'succeeded');
      assert.equal(await press(last, {}), 'succeeded');
    }),
);
