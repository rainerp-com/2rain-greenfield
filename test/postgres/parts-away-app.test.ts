// postgres-suite: postgres-991 (estimate 240 s)
/**
 * PARTS-1, TRIAL: an outside program at the real door, on a record type that no
 * code names. A box and an answer of it are put away and come back; what the
 * program sends for them, and what it is told of them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { registerEnginePart } from '../../packages/canonical-model/src/engine-parts.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { NS, ZIBBETS } from '../helpers/program-door-world.js';
import { field, withSignedApp, ZIBBET } from '../helpers/signed-app-world.js';

const act = (name: string) => `${NS}operation.custom_zibbet_${name}`;
const right = (name: string) => `${NS}permission.custom_zibbet_${name}`;
const about = (name: string) => ({
  partId: `made.up:part.${name.toLowerCase()}`,
  label: name,
  about: `${name} of a yard.`,
  takenOff: ['What was typed stays.'],
  clock: 'none' as const,
});
const GALE = `${NS}option.custom_zibbet_wind_gale`;
registerEnginePart({
  ...about('Weights'),
  boxes: () => [{ fieldId: field('weight'), fill: '1' }],
});
registerEnginePart({
  ...about('Gales'),
  choices: () => [{ fieldId: field('wind'), optionId: GALE }],
});
const turn = (show: boolean) => ({
  kind: 'changeSet',
  patches: ['weights', 'gales'].map((name) => ({
    kind: 'declareEnginePart',
    part: `made.up:part.${name}`,
    show,
  })),
});

test('an outside program meets the same wall', async (t) => {
  await withSignedApp(
    [
      {
        kind: 'saveStaffRole',
        role: {
          roleKey: 'yard-app',
          label: 'Yard app',
          applicationPermissions: ['create', 'read', 'update'].map(right),
          choices: ['app', 'appAlone'],
        },
      },
      {
        kind: 'addField',
        entity: ZIBBET,
        field: { label: 'Wind', type: 'choice', options: ['Calm', 'Gale'] },
      },
    ],
    async (app) => {
      // An app makes alone only what is still a draft.
      await app.goLive({
        kind: 'declareLifecycle',
        entity: ZIBBET,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Done' }],
        transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
      });
      assert.equal(await app.choose(), 'needsPasskey');
      await app.sign();
      const table = await app.tableOf('custom_zibbet');
      const column = (name: string) => physicalNameFor('column', field(name));
      const stored = async (id: string) =>
        (
          await app.pool.query<Record<string, unknown>>(
            `SELECT ${column('weight')} AS weight, ${column('wind')} AS wind FROM ${table} WHERE record_id=$1`,
            [id],
          )
        ).rows[0];
      const count = async () =>
        (
          await app.pool.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM ${table} WHERE archived_at IS NULL`,
          )
        ).rows[0]!.n;
      const send = async (
        name: string,
        more: Record<string, unknown> = {},
        asked: object = { act: act('create') },
      ) => {
        await app.forgetCalls();
        return app.call(
          app.connection,
          app.key,
          {
            ...asked,
            key: randomUUID(),
            values: { ...(name && { [field('name')]: name }), ...more },
          },
          { path: 'do' },
        );
      };
      const read = async () => {
        await app.forgetCalls();
        return JSON.stringify(
          (await app.call(app.connection, app.key, { list: ZIBBETS })).body,
        );
      };
      const first = await send('Alder', {
        [field('weight')]: '12.5',
        [field('wind')]: GALE,
      });
      assert.equal(first.status, 200, JSON.stringify(first.body));
      const old = first.body.record!;
      assert.ok((await read()).includes('12.5'));

      await app.goLive(turn(false));
      await t.test('what it sends', async () => {
        const quiet = await send('Birch');
        assert.equal(quiet.status, 200, JSON.stringify(quiet.body));
        assert.equal(Number((await stored(quiet.body.record!))!.weight), 1);
        const before = await count();
        for (const more of [
          { [field('weight')]: '7' },
          { [field('wind')]: GALE },
        ]) {
          const said = await send('Cedar', more);
          t.diagnostic(
            `told: ${String(said.status)} ${JSON.stringify(said.body)}`,
          );
          assert.notEqual(said.status, 200);
        }
        const same = await send('Dogwood', { [field('weight')]: '1' });
        t.diagnostic(
          `the filler: ${String(same.status)} ${JSON.stringify(same.body)}`,
        );
        const changed = await send(
          '',
          { [field('weight')]: '1' },
          { act: act('update'), record: old, revision: 1 },
        );
        t.diagnostic(
          `an edit: ${String(changed.status)} ${JSON.stringify(changed.body)}`,
        );
        assert.notEqual(changed.status, 200);
        assert.equal(await count(), before + (same.status === 200 ? 1 : 0));
        assert.equal(Number((await stored(old))!.weight), 12.5);
      });
      await t.test('what it reads', async () => {
        const told = await read();
        assert.ok(told.includes('Alder'), told.slice(0, 500));
        assert.ok(!told.includes(field('weight')), told.slice(0, 900));
        assert.ok(!told.includes('12.5'));
        t.diagnostic(told.slice(0, 700));
      });
      await app.goLive(turn(true));
      await t.test('and it is all there again', async () => {
        // As after every change of a design: what is back again waits for a yes.
        const unsaid = await send('Fir', { [field('weight')]: '7' });
        t.diagnostic(`before the owner's yes: ${String(unsaid.status)}`);
        if ((await app.choose()) === 'needsPasskey') await app.sign();
        assert.ok((await read()).includes('12.5'));
        const more = await send('Elm', { [field('weight')]: '7' });
        assert.equal(more.status, 200, JSON.stringify(more.body));
        assert.equal(Number((await stored(more.body.record!))!.weight), 7);
        assert.equal((await stored(old))!.wind, GALE);
      });
    },
  );
});
