// postgres-suite: postgres-964 (estimate 200 s)
/**
 * CHANGE-ACT: what an action has to have filled in is asked at every door. Here
 * a list of rows whose records do the action, a button over ticked rows, and the
 * assistant; the page is in `action-asks-page`, a workflow and an app in
 * `action-asks-yes`. On a record type that no code names, on the served
 * application.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  OperationsAgentSession,
  type PlanForApproval,
} from '../../packages/operations-agent/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  authoredWith,
  baseAuthored,
  NS,
} from '../helpers/change-history-fixture.js';
import { said, withShop } from '../helpers/file-import-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { tickPresses } from '../helpers/tick-pages.js';
import { tickedButton } from '../helpers/ticked-buttons.js';

type Json = Record<string, unknown>;
const WUG = `${NS}:entity.custom_wug`;
const f = (name: string) => `${NS}:field.custom_wug_${name}`;
const SHUT = `${NS}:operation.custom_wug_action_shut_it`;
const DESIGN: readonly Json[] = [
  {
    kind: 'addRecordType',
    label: 'Wug',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Slip', type: 'text' },
      { label: 'Loss', type: 'decimal', scale: 2 },
      { label: 'Note', type: 'text' },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: WUG,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Shut' }],
    transitions: [{ label: 'Shut it', from: 'Open', to: 'Shut' }],
  },
  {
    kind: 'extendLifecycle',
    entity: WUG,
    states: [],
    transitions: [],
    asking: [
      {
        action: 'Shut it',
        asks: [f('slip'), f('loss'), f('note')],
        mustFill: [f('slip'), f('loss')],
      },
    ],
  },
  {
    kind: 'declareFileImport',
    entity: WUG,
    take: true,
    step: SHUT,
    columns: [f('name'), f('slip'), f('loss')],
  },
];
const release = () => {
  const button = tickedButton(authoredWith(DESIGN), {
    list: `${NS}:surface.custom_wug_list`,
    label: 'Shut these',
    action: SHUT,
    together: 'each',
  });
  const authored = authoredWith([...DESIGN, button]);
  authored.package = baseAuthored().package;
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
};

test('every door asks for what the action has to have', async (t) => {
  await withShop(async (w) => {
    const all = async () =>
      (await w.live(WUG)).map((row) => {
        const values = Object.values(row).map(String);
        return {
          recordId: String(row.record_id),
          shut: values.some((one) => one.endsWith('_shut')),
          values,
        };
      });
    const named = async (name: string) => {
      const found = (await all()).find(({ values }) => values.includes(name));
      assert.ok(found, name);
      return found;
    };
    const add = async (name: string, more: Json = {}) => {
      const recordId = crypto.randomUUID();
      const made = await w.f.invoke('custom_wug_create', {
        recordId,
        legalEntityId: w.f.scope,
        values: { [f('name')]: name, ...more },
        relations: {},
      } as never);
      assert.equal(made.outcome, 'succeeded');
      return recordId;
    };

    await t.test(
      'a file: each row says it, or is refused by name',
      async () => {
        const short = await w.press(
          'custom_wug',
          'check',
          'Name,Slip,Loss\nAlder,S-1,2.5\nBirch,,1\n',
        );
        const read = said(short.html);
        console.log('# a file with a row without it:', read.slice(0, 900));
        assert.match(read, /Slip/u);
        const done = await w.bring(
          'custom_wug',
          'Name,Slip,Loss\nAlder,S-1,2.5\nCedar,S-2,3\n',
        );
        assert.equal(done.status, 200, said(done.html));
        for (const name of ['Alder', 'Cedar'])
          assert.ok((await named(name)).shut, `${name}: ${said(done.html)}`);
      },
    );

    await t.test('ticked rows: once for all of them', async () => {
      const ids = [await add('Dogwood'), await add('Elder')];
      const { tick, review, yes } = tickPresses(async (form) => {
        const path = w.listPath('custom_wug');
        if (!form) return w.get(path);
        const answer = await fetch(w.f.app.baseUrl + path, {
          method: 'POST',
          headers: {
            cookie: 'northstar-demo-actor=manager',
            origin: new URL(w.f.app.baseUrl).origin,
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ ...form }).toString(),
        });
        return { status: answer.status, html: await answer.text() };
      }, 'Shut these');
      const asked = await tick(ids);
      for (const label of ['Slip', 'Loss', 'Note'])
        assert.match(said(asked.html), new RegExp(label, 'u'));
      const names = [...asked.html.matchAll(/name="(once_\d+)"/gu)].map(
        ([, name]) => name!,
      );
      console.log('# boxes over rows:', names.join(' '));
      const answers = (slip: string) =>
        Object.fromEntries(
          names.map((name, at) => [
            name,
            // In the order of the button: what the action asks, sorted by none.
            [slip, '4', 'n'][at] ?? '',
          ]),
        );
      const empty = await review(asked, answers(''));
      assert.ok(!(await named('Dogwood')).shut);
      console.log('# ticked rows without it:', said(empty.html).slice(0, 700));
      const full = await review(asked, answers('S-9'));
      const { status, html } = await (async () => {
        const answer = await fetch(w.f.app.baseUrl + w.listPath('custom_wug'), {
          method: 'POST',
          headers: {
            cookie: 'northstar-demo-actor=manager',
            origin: new URL(w.f.app.baseUrl).origin,
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams(yes(full)).toString(),
        });
        return { status: answer.status, html: await answer.text() };
      })();
      assert.ok(status < 400, said(html));
      for (const name of ['Dogwood', 'Elder']) {
        const one = await named(name);
        assert.ok(one.shut, said(html));
        assert.ok(one.values.includes('S-9'), one.values.join(' '));
      }
    });

    await t.test(
      'the assistant: with a person’s yes, or in words',
      async () => {
        const recordId = await add('Fir');
        const cards: PlanForApproval[] = [];
        const session = new OperationsAgentSession({
          runtime: w.f.app.runtime,
          personHeaders: { cookie: 'northstar-demo-actor=manager' },
          companyId: w.f.scope,
          approve: (card) => {
            cards.push(card);
            return Promise.resolve(true);
          },
          immediateEdits: [],
        });
        await session.call('erp_query', {
          queryId: 'custom_wug_list',
          arguments: {},
        } as never);
        const plan = async (values?: Json) => {
          const { content } = await session.call('erp_plan', {
            intents: [
              {
                operationId: 'custom_wug_action_shut_it',
                target: recordId,
                ...(values && { arguments: values }),
              },
            ],
          } as never);
          const { planId } = content as { planId?: string };
          const planned = JSON.stringify(content);
          if (!planId) return planned;
          const done = await session.call('erp_execute', {
            planId,
            executionIdempotencyKey: crypto.randomUUID(),
          } as never);
          return `${planned} ${JSON.stringify(done.content)}`;
        };
        const without = await plan({ note: 'only this' });
        console.log('# the assistant without it:', without.slice(-900));
        assert.match(without, /“?(?:Slip|Loss)”?[^"]*filled in/u);
        assert.ok(!(await named('Fir')).shut);
        const full = await plan({ slip: 'S-7', loss: '1.5' });
        assert.ok((await named('Fir')).shut, full);
        assert.ok(JSON.stringify(cards.at(-1)).includes('S-7'));
      },
    );
  }, release());
});
