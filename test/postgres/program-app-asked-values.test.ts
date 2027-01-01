// postgres-suite: postgres-898 (estimate 200 s)
/**
 * STANDING-YES-1A: an app of the company asks for an act that wants a reason of
 * whoever does it. The app cannot send one; the page of "Say yes" has the box,
 * and what the person wrote is what is stored.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { WORKFLOW_OPEN_SOURCE } from '../../packages/canonical-model/src/workflow-sources.js';
import {
  pressedList,
  seatTheOwner,
  takeReadyList,
} from '../helpers/app-lists.js';
import { NS } from '../helpers/program-door-world.js';
import { field, withSignedApp, ZIBBET } from '../helpers/signed-app-world.js';

const act = (name: string) => `${NS}operation.custom_zibbet_${name}`;
const right = (name: string) => `${NS}permission.custom_zibbet_${name}`;
const WHY = `${NS}field.custom_zibbet_why`;
const role = (
  names: readonly string[],
  choices: readonly string[] = ['app', 'appShared'],
) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey: 'yard-app',
    label: 'Yard app',
    applicationPermissions: names.map((one) => right(one)).sort(),
    choices,
  },
});
const DESIGN = [
  {
    kind: 'addField',
    entity: ZIBBET,
    field: { label: 'Why', type: 'text' },
  },
  {
    kind: 'declareLifecycle',
    entity: ZIBBET,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Done' }],
    transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
  },
  {
    kind: 'extendLifecycle',
    entity: ZIBBET,
    states: [{ label: 'Stopped' }],
    transitions: [{ label: 'Stop', from: 'Open', to: 'Stopped', asks: [WHY] }],
  },
];

test('an app asks for an act that wants a reason, and the person gives it on the page', async () => {
  await withSignedApp([role(['create', 'read']), ...DESIGN], async (signed) => {
    await signed.member(
      signed.owner,
      await signed.role([[right('action_stop'), ZIBBET]]),
      null,
    );
    await signed.goLive(role(['action_stop', 'create', 'read']));
    await takeReadyList(signed, WORKFLOW_OPEN_SOURCE);
    await seatTheOwner(signed);
    assert.equal(await signed.choose(), 'needsPasskey');
    await signed.sign();
    const send = async (path: 'ask', asked: Record<string, unknown>) => {
      await signed.forgetCalls();
      const said = await signed.call(
        signed.connection,
        signed.key,
        { key: randomUUID(), ...asked },
        { path },
      );
      return {
        status: said.status,
        body: said.body as unknown as { readonly ask?: string },
      };
    };
    const list = pressedList(
      signed,
      `${NS}surface.custom_asked_by_a_workflow_or_an_app_list`,
    );
    const table = await signed.tableOf('custom_zibbet');
    const row = async () =>
      (
        await signed.pool.query<{ id: string; text: string }>(
          `SELECT record_id::text AS id, to_jsonb(r)::text AS text FROM ${table} r WHERE archived_at IS NULL ORDER BY 1`,
        )
      ).rows;
    const made = await send('ask', {
      act: act('create'),
      values: { [field('name')]: 'Alder' },
    });
    assert.equal(made.status, 200, JSON.stringify(made.body));
    const before = new Set((await row()).map(({ id }) => id));
    await (await list.review('sayYes', made.body.ask!)).yes();
    const record = (await row()).find(({ id }) => !before.has(id))!.id;

    const stop = { act: act('action_stop'), record, revision: 1 };
    // The app cannot answer for the person.
    assert.equal(
      (await send('ask', { ...stop, values: { [WHY]: 'The app says so.' } }))
        .status,
      422,
    );
    const { body, status } = await send('ask', stop);
    assert.equal(status, 200, JSON.stringify(body));
    const form = await list.review('sayYes', body.ask!, { value1: '' });
    const why = await list.review('sayYes', body.ask!, {
      value1: 'It rattled.',
    });
    assert.match(why.says, /Why\s+.*It rattled\./u, why.says);
    assert.match(why.says, /Open\s+Stopped/u);
    assert.match(await why.yes(), /Done: Stop/u);
    assert.match(
      (await row()).find(({ id }) => id === record)!.text,
      /It rattled\./u,
    );
    // What was left empty is no value of anybody.
    assert.doesNotMatch(form.says, /The app says so/u);
  });
});

test('a move without a condition has something to say: whoever says yes reads it on that page too', async () => {
  const alone = (names: readonly string[]) => role(names, ['app', 'appAlone']);
  await withSignedApp(
    [alone(['create', 'read']), ...DESIGN],
    async (signed) => {
      await signed.member(
        signed.owner,
        await signed.role([[right('action_finish'), ZIBBET]]),
        null,
      );
      await signed.goLive(alone(['action_finish', 'create', 'read']));
      await takeReadyList(signed, WORKFLOW_OPEN_SOURCE);
      await seatTheOwner(signed);
      assert.equal(await signed.choose(), 'needsPasskey');
      await signed.sign();
      const send = async (path: 'ask' | 'do', asked: object) => {
        await signed.forgetCalls();
        const { body, status } = await signed.call(
          signed.connection,
          signed.key,
          { key: randomUUID(), ...asked },
          { path },
        );
        assert.equal(status, 200, JSON.stringify(body));
        return body as unknown as {
          readonly ask?: string;
          readonly record?: string;
        };
      };
      const { record } = await send('do', {
        act: act('create'),
        values: { [field('name')]: 'Alder' },
      });
      const { ask } = await send('ask', {
        act: act('action_finish'),
        record,
        revision: 1,
      });
      const seen = await pressedList(
        signed,
        `${NS}surface.custom_asked_by_a_workflow_or_an_app_list`,
      ).review('sayYes', ask!);
      // Once: by the act, and not again by the words that stand beside it.
      assert.equal(
        seen.says.split('Nobody has checked it').length,
        2,
        seen.says,
      );
      assert.match(await seen.yes(), /Done: Finish/u);
    },
  );
});
