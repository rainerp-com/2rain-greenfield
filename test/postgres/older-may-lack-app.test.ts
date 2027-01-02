// postgres-suite: postgres-419 (estimate 175 s)
/**
 * CHANGE-MUST: an app outside makes no record without a box that a new record
 * is asked for, and reads which one it is. On a record type that no code names.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withSignedApp } from '../helpers/signed-app-world.js';

const NS = 'northstar.app';
const entity = (type: string) => `${NS}:entity.custom_${type}`;
const field = (type: string, name: string) =>
  `${NS}:field.custom_${type}_${name}`;

test('an app outside', { timeout: 1_200_000 }, () =>
  withSignedApp(
    [
      {
        kind: 'saveStaffRole',
        role: {
          roleKey: 'yard-app',
          label: 'Yard app',
          applicationPermissions: ['create', 'read', 'update'].map(
            (name) => `${NS}:permission.custom_zibbet_${name}`,
          ),
          choices: ['app', 'appAlone'],
        },
      },
    ],
    async (app) => {
      await app.goLive({
        kind: 'addField',
        entity: entity('zibbet'),
        field: {
          label: 'Colour',
          type: 'text',
          required: true,
          olderRecords: 'newOnly',
        },
      });
      assert.equal(await app.choose(), 'needsPasskey');
      await app.sign();
      const make = async (key: string, values: Record<string, unknown>) => {
        await app.forgetCalls();
        const { status, body } = await app.call(
          app.connection,
          app.key,
          { act: `${NS}:operation.custom_zibbet_create`, key, values },
          { path: 'do' },
        );
        return { status, body: JSON.stringify(body) };
      };
      const name = { [field('zibbet', 'name')]: 'Alder' };
      const without = await make('make-without-colour', name);
      console.log('# an app without', without.status, without.body);
      assert.ok(without.status >= 400 && without.status < 500, without.body);
      assert.match(without.body, /colour/iu);
      const all = await make('make-with-colour', {
        ...name,
        [field('zibbet', 'colour')]: 'green',
      });
      assert.equal(all.status, 200, all.body);
    },
  ),
);
