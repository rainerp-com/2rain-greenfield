// postgres-suite: postgres-424 (estimate 327 s)
/**
 * DOOR-2, slice 2: an app does by itself what the design and the yes let it do
 * alone, once for each key, and everything else is told to ask. Through the door,
 * on types that no code names; and what the answering login could do past the
 * gateway, which is nothing beside the one act that is open.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { PoolClient } from 'pg';

import {
  BUSINESS_CHANGE_DOCUMENT_VERSION,
  TRUST_DOMAIN_EVENT_VERSION,
  TRUST_OUTBOX_VERSION,
} from '../../packages/platform-runtime/src/trust/contracts.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import {
  KIT,
  PROGRAM_SOURCES,
} from '../../packages/canonical-model/src/program-source.js';
import { kitRelation } from '../../packages/postgres-provider/src/program-kit-read.js';
import {
  OWNER,
  pressedList,
  seatTheOwner,
  takeReadyList,
} from '../helpers/app-lists.js';
import {
  CUSTOMER,
  ITEM,
  lineField,
  LOOM_ORDERS,
  ORDER,
  ORDER_LINE,
  orderField,
  PARENT,
} from '../helpers/loom-orders.js';
import { NS, sharedRead } from '../helpers/program-door-world.js';
import {
  field,
  withSignedApp,
  ZIBBET,
  type SignedApp,
} from '../helpers/signed-app-world.js';

const act = (name: string) => `${NS}operation.custom_zibbet_${name}`;
const right = (name: string) => `${NS}permission.custom_zibbet_${name}`;
const DESIGN = [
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
    kind: 'declareLifecycle',
    entity: ZIBBET,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Done' }],
    transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
  },
];

const doing = (app: SignedApp) => {
  const { connection, call, forgetCalls } = app;
  const again = { key: app.key };
  const send = async (asked: Record<string, unknown>) => {
    await forgetCalls();
    const { status, body } = await call(connection, again.key, asked, {
      path: 'do',
    });
    return { status, body };
  };
  return {
    /** Its key by now. */
    again,
    send,
    make: (name: string, more: Record<string, unknown> = {}) =>
      send({
        act: act('create'),
        key: `make-${name.slice(0, 20)}`,
        values: { [field('name')]: name },
        ...more,
      }),
    change: (record: string, revision: number, name: string) =>
      send({
        act: act('update'),
        key: `change-${name.replaceAll(' ', '-')}-${String(revision)}`,
        record,
        revision,
        values: { [field('name')]: name },
      }),
  };
};

test('an app does alone what was signed, once, and asks for the rest', async (t) => {
  await withSignedApp(DESIGN, async (app) => {
    const { pool, tenant, choose, sign, tableOf } = app;
    const { again, send, make, change } = doing(app);
    const table = await tableOf('custom_zibbet');
    const count = async () =>
      (
        await pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM ${table} WHERE tenant_id=$1 AND archived_at IS NULL`,
          [tenant],
        )
      ).rows[0]!.n;

    await t.test('nothing before the yes', async () => {
      assert.equal((await make('Early')).status, 401);
      assert.equal(await choose(), 'needsPasskey');
      await sign();
    });

    let made = '';
    let theirs = '';
    await t.test('a draft is made once, however often it is sent', async () => {
      const before = await count();
      const first = await make('Alder', {
        values: { [field('name')]: 'Alder', [field('weight')]: '12.5' },
      });
      assert.equal(first.status, 200, JSON.stringify(first.body));
      made = first.body.record!;
      assert.equal(first.body.revision, 1);
      const same = {
        values: { [field('name')]: 'Alder', [field('weight')]: '12.5' },
      };
      assert.deepEqual(await make('Alder', same), first);
      assert.equal(await count(), before + 1);
      // The same key for something else is told, and does nothing.
      const other = await make('Alder', { values: { [field('name')]: 'Elm' } });
      assert.equal(other.status, 409);
      assert.match(other.body.error!, /This key was used for something else/u);
      assert.equal(await count(), before + 1);
    });

    await t.test('two at once make one', async () => {
      await app.forgetCalls();
      const before = await count();
      const ask = () =>
        app.call(
          app.connection,
          app.key,
          {
            act: act('create'),
            key: 'make-Birch',
            values: { [field('name')]: 'Birch' },
          },
          { path: 'do' },
        );
      const both = await Promise.all([ask(), ask()]);
      assert.deepEqual(
        both.map(({ status }) => status),
        [200, 200],
        JSON.stringify(both.map(({ body }) => body)),
      );
      assert.equal(both[0].body.record, both[1].body.record);
      assert.equal(await count(), before + 1);
    });

    await t.test(
      'its history names the app, no person, and what changed',
      async () => {
        const { rows } = await pool.query(
          `SELECT i.outcome, i.channel, i.execution_principal_kind AS kind, i.execution_principal_id=$2 AS app, i.subject_principal_id AS person,
                d.revision::int AS revision, e.event_type AS event, a.stands, a.before, a.after,
                (SELECT array_agg(c->>'fieldId' ORDER BY c->>'fieldId') FROM jsonb_array_elements(d.changes) c) AS changed,
                (SELECT count(*)::int FROM platform.record_creation_occurrences o WHERE o.record_id::text=d.record_id) AS told
           FROM platform.trust_business_change_documents d JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
           JOIN platform.trust_domain_events e USING (tenant_id,environment_id,invocation_id) JOIN platform.connection_acts a USING (invocation_id)
          WHERE d.record_id=$1`,
          [made, app.principal],
        );
        assert.deepEqual(rows, [
          {
            outcome: 'SUCCEEDED',
            channel: 'API',
            kind: 'SERVICE',
            app: true,
            person: null,
            revision: 1,
            event: `${NS}event.custom_zibbet_create`,
            stands: 'done',
            before: null,
            after: null,
            changed: [
              'legalEntityId',
              field('name').replace(':', '.'),
              field('weight').replace(':', '.'),
              'recordLifecycle',
            ],
            told: 1,
          },
        ]);
      },
    );

    await t.test('it changes a draft at the revision it read', async () => {
      const first = await change(made, 1, 'Alder two');
      assert.equal(first.status, 200, JSON.stringify(first.body));
      assert.equal(first.body.revision, 2);
      const late = await change(made, 1, 'Alder three');
      assert.equal(late.status, 409);
      assert.match(late.body.error!, /Somebody changed this record/u);
      // Sent again, the first answer: not "somebody changed it".
      assert.deepEqual(await change(made, 1, 'Alder two'), first);
      // An amount of a record that is there is a person's.
      const amount = await send({
        act: act('update'),
        key: 'change-weight',
        record: made,
        revision: 2,
        values: { [field('weight')]: '99' },
      });
      assert.equal(amount.status, 409);
      assert.match(amount.body.error!, /needs a person’s yes/u);
      const wrong = await make('x'.repeat(5000));
      assert.equal(wrong.status, 422, JSON.stringify(wrong.body));
      assert.equal(wrong.body.field, field('name'));
    });

    await t.test(
      'the page for its programmer has an example that works',
      async () => {
        const told = await app.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            app.as(pool, app.owner, (client) =>
              kitRelation({
                client,
                view,
                companies: [{ company: app.company }],
              } as never),
            ),
        );
        assert.ok(told.kind === 'rows');
        const acts = told.rows.filter(({ values }) =>
          String(values[KIT.address]).endsWith('/do'),
        );
        assert.equal(acts.length, 2, JSON.stringify(acts));
        const makes = acts.find(({ rowId }) =>
          rowId.endsWith('_create'),
        )!.values;
        // An amount may stand in a new one, and in no change.
        assert.match(String(makes[KIT.gives]), /custom_zibbet_weight/u);
        const changes = acts.find(({ rowId }) => rowId.endsWith('_update'))!;
        assert.doesNotMatch(
          String(changes.values[KIT.gives]),
          /custom_zibbet_weight/u,
        );
        const example = String(makes[KIT.send]).split('\n')[1]!;
        const said = await send(JSON.parse(example) as Record<string, unknown>);
        assert.equal(said.status, 200, JSON.stringify(said.body));
      },
    );

    await t.test('another company, no record, no act: one answer', async () => {
      const cedar = await app.create(
        'custom_zibbet',
        { name: 'Cedar', weight: '1', rate: '1' },
        {},
        true,
        randomUUID(),
        app.secondCompany,
      );
      theirs = cedar.recordId;
      const said = [
        await change(theirs, 1, 'Mine now'),
        await change(randomUUID(), 1, 'Nobody'),
        await send({ act: `${NS}operation.item_create`, key: 'an-item-1' }),
        await send({
          act: act('archive'),
          key: 'archive-1',
          record: made,
          revision: 2,
        }),
      ];
      for (const one of said) {
        assert.equal(one.status, 404, JSON.stringify(said));
        assert.deepEqual(one.body, said[0]!.body);
      }
      // A company, a person or a yes is no part of a call.
      for (const more of ['company', 'legalEntityId', 'approvedBy'])
        assert.equal(
          (await make('Named', { [more]: app.secondCompany })).status,
          400,
        );
    });

    /** What the answering login says to the database itself, in a call of its own. */
    const past = async <T>(
      run: (client: PoolClient) => Promise<T>,
    ): Promise<T> => {
      await app.forgetCalls();
      const held = await app.taken({
        connection: app.connection,
        company: app.company,
        key: app.key,
        principal: app.principal,
      });
      try {
        return await withTrustedRequestTransaction(
          app.pools.program,
          await app.contextOf(held),
          run,
        );
      } finally {
        await app.close(held);
      }
    };
    const live = async () =>
      (
        await pool.query<{ pointer: string; release: string; fence: string }>(
          'SELECT pointer_id AS pointer, release_id AS release, fence::text FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
          [tenant, app.environment],
        )
      ).rows[0]!;
    const openAct = async (client: PoolClient, name: string) => {
      const { pointer, release, fence } = await live();
      await client.query('SELECT platform.program_act_open($1,$2,$3,$4,$5)', [
        act(name),
        randomUUID(),
        pointer,
        release,
        fence,
      ]);
    };
    const write = (
      client: PoolClient,
      record: string,
      revision: number | null,
      given: Record<string, unknown>,
    ) =>
      client.query<{ done: boolean }>(
        'SELECT platform.program_act_write($1,$2,$3) AS done',
        [record, revision, JSON.stringify(given)],
      );

    await t.test('the login itself writes nothing beside the act', async () => {
      const name = field('name');
      const before = await count();
      const refused = async (
        why: RegExp,
        run: (client: PoolClient) => Promise<unknown>,
      ) => assert.rejects(past(run), (error: Error) => why.test(error.message));
      await refused(/permission denied for table/u, (client) =>
        client.query(`UPDATE ${table} SET revision=revision`),
      );
      await refused(/permission denied for table/u, (client) =>
        client.query('INSERT INTO platform.connection_acts DEFAULT VALUES'),
      );
      await refused(/program\.notCalling/u, (client) =>
        write(client, randomUUID(), null, { [name]: 'x' }),
      );
      await refused(/program\.asks/u, (client) => openAct(client, 'archive'));
      const inAct = (
        why: RegExp,
        kind: string,
        run: (client: PoolClient) => Promise<unknown>,
      ) =>
        refused(why, async (client) => {
          await openAct(client, kind);
          await run(client);
        });
      // What was posted is asked before each write, in a live call alone: a
      // list that came back empty without one would let everything through.
      const posted = (client: PoolClient) =>
        client.query<{ types: string[] }>(
          'SELECT north_star_internal.posting_rule_types() AS types',
        );
      assert.deepEqual((await past(posted)).rows, [{ types: [] }]);
      await refused(/program\.notCalling/u, async (client) => {
        await client.query(
          "SELECT set_config('north_star.program_call','',true)",
        );
        await posted(client);
      });
      // A field of a person, the stage, a column that is no field, another company.
      const stage = `${NS}derived_state_field.machine.custom_zibbet`;
      for (const [column, value] of [
        [field('weight'), '9'],
        [stage, `${NS}state.custom_zibbet_done`],
        ['archived_at', '2026-01-01'],
      ] as const)
        await inAct(/program\.beyondTheAct/u, 'update', (client) =>
          write(client, made, 2, { [column]: value }),
        );
      await inAct(/program\.beyondTheAct/u, 'create', (client) =>
        write(client, randomUUID(), null, {
          [name]: 'x',
          [stage]: `${NS}state.custom_zibbet_done`,
        }),
      );
      await inAct(/program\.beyondTheAct/u, 'create', (client) =>
        write(client, randomUUID(), null, {
          [name]: 'x',
          legal_entity_id: app.secondCompany,
        }),
      );
      // A record of another company, and one that somebody changed: nothing there.
      for (const [record, revision] of [
        [theirs, 1],
        [made, 1],
      ] as const)
        assert.equal(
          await past(async (client) => {
            await openAct(client, 'update');
            const { rows } = await write(client, record, revision, {
              [name]: 'x',
            });
            await client.query('ROLLBACK; BEGIN');
            return rows[0]!.done;
          }),
          false,
        );
      // Nor without what every record of the type has.
      await inAct(/violates not-null/u, 'create', (client) =>
        write(client, randomUUID(), null, {}),
      );
      // One act in a call, one record in an act, and no act without its history.
      await inAct(/duplicate key/u, 'update', (client) =>
        openAct(client, 'update'),
      );
      await inAct(/program\.notCalling/u, 'create', async (client) => {
        await write(client, randomUUID(), null, { [name]: 'one' });
        await write(client, randomUUID(), null, { [name]: 'two' });
      });
      await inAct(
        /program\.actNotWhole|without an audit row/u,
        'create',
        (client) => write(client, randomUUID(), null, { [name]: 'Unsaid' }),
      );
      assert.equal(await count(), before);
    });

    await t.test('nor a history that is not what happened', async () => {
      const name = field('name');
      const before = await count();
      const [{ rows: released }, { rows: trailBefore }] = await Promise.all([
        pool.query<{ hash: string }>(
          'SELECT r.content_hash AS hash FROM platform.tenant_releases r JOIN platform.active_release_pointers p USING (tenant_id,environment_id,release_id) WHERE (p.tenant_id,p.environment_id)=($1,$2)',
          [tenant, app.environment],
        ),
        pool.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM platform.trust_action_invocations WHERE outcome='SUCCEEDED' AND execution_principal_id=$1",
          [app.principal],
        ),
      ]);
      /** A new record and its history by hand, with one thing wrong in it. */
      const told = (
        wrong: {
          outcome?: string;
          said?: string;
          changes?: unknown[];
          record?: string;
          twice?: 'before' | 'after';
        } = {},
      ) =>
        past(async (client) => {
          const { pointer, release, fence } = await live();
          const [key, record, invocation, document, event, outbox] = Array.from(
            { length: 6 },
            () => randomUUID(),
          ) as [string, string, string, string, string, string];
          await client.query(
            'SELECT platform.program_act_open($1,$2,$3,$4,$5)',
            [act('create'), key, pointer, release, fence],
          );
          await write(client, record, null, { [name]: 'Rowan' });
          const row = (id: string) =>
            client.query(
              `INSERT INTO platform.trust_action_invocations(tenant_id,environment_id,invocation_id,invocation_version,request_id,action_id,channel,outcome,correlation_id,release_id,release_content_hash,
               execution_principal_kind,execution_principal_id,policy_evidence_version,policy_decision,policy_version,policy_evaluator_version,policy_inputs,metadata,failure_code,change_document_id,domain_event_id,outbox_id)
             SELECT i.tenant_id,i.environment_id,$2,i.invocation_version,current_setting('north_star.request_id')::uuid,i.action_id,i.channel,$3,gen_random_uuid(),$4,$5,
               i.execution_principal_kind,i.execution_principal_id,i.policy_evidence_version,CASE $3 WHEN 'DENIED' THEN 'DENY' ELSE 'ALLOW' END,i.policy_version,i.policy_evaluator_version,i.policy_inputs,i.metadata,
               CASE $3 WHEN 'SUCCEEDED' THEN NULL ELSE 'NOT_ALLOWED' END,$6,$7,$8
               FROM platform.trust_action_invocations i WHERE i.action_id=$1 AND i.outcome='SUCCEEDED' LIMIT 1`,
              [
                act('create'),
                id,
                wrong.outcome ?? 'SUCCEEDED',
                release,
                released[0]!.hash,
                ...(wrong.outcome
                  ? [null, null, null]
                  : id === invocation
                    ? [document, event, outbox]
                    : [randomUUID(), randomUUID(), randomUUID()]),
              ],
            );
          if (wrong.twice === 'before') await row(randomUUID());
          await row(invocation);
          if (wrong.twice === 'after') await row(randomUUID());
          await client.query('SELECT platform.program_act_close($1)', [
            JSON.stringify({
              invocationId: invocation,
              recordId: wrong.record ?? record,
              key,
              inputDigest: 'a'.repeat(64),
              changes: wrong.changes ?? [
                {
                  classification: 'INTERNAL',
                  fieldId: field('name').replace(':', '.'),
                  oldState: { state: 'ABSENT' },
                  newState: { state: 'VALUE', value: wrong.said ?? 'Rowan' },
                },
              ],
              result: {},
              documentVersion: BUSINESS_CHANGE_DOCUMENT_VERSION,
              eventVersion: TRUST_DOMAIN_EVENT_VERSION,
              eventSchema: 'x',
              outboxVersion: TRUST_OUTBOX_VERSION,
            }),
          ]);
        });
      const falsely = (error: Error) =>
        /program\.falseHistory/u.test(error.message);
      await assert.rejects(told({ said: 'Another tree' }), falsely);
      await assert.rejects(told({ changes: [] }), falsely, 'left out');
      const honest = {
        classification: 'INTERNAL',
        fieldId: field('name').replace(':', '.'),
        oldState: { state: 'ABSENT' },
        newState: { state: 'VALUE', value: 'Rowan' },
      };
      // That it was joined with another record is no field of it.
      const joined = { ...honest, fieldId: 'mergedInto' };
      await assert.rejects(told({ changes: [honest, joined] }), falsely);
      await assert.rejects(told({ changes: [honest, honest] }), falsely);
      // A new record was nothing before.
      const wasBirch = { state: 'VALUE', value: 'Birch' };
      await assert.rejects(
        told({ changes: [{ ...honest, oldState: wasBirch }] }),
        falsely,
      );
      await assert.rejects(told({ record: made }), falsely);
      await assert.rejects(told({ outcome: 'DENIED' }), falsely);
      for (const twice of ['before', 'after'] as const)
        await assert.rejects(told({ twice }), falsely, `told twice, ${twice}`);
      assert.equal(await count(), before);
      assert.deepEqual(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM platform.trust_action_invocations WHERE outcome='SUCCEEDED' AND execution_principal_id=$1",
            [app.principal],
          )
        ).rows,
        trailBefore,
      );
      // The same by hand with nothing wrong goes through, so it was each of these.
      await told();
      assert.equal(await count(), before + 1);
    });

    await t.test('a key that ends in the middle leaves nothing', async () => {
      const before = await count();
      let ended: Promise<unknown> = Promise.resolve();
      try {
        await assert.rejects(
          past(async (client) => {
            await openAct(client, 'create');
            await write(client, randomUUID(), null, {
              [field('name')]: 'Late',
            });
            // Ending the keys waits two seconds for the act, and then goes on.
            ended = app.byOwner(
              'SELECT platform.connection_key_end_all($1,$2)',
              [app.company, app.connection],
            );
            await ended;
            await client.query('SET CONSTRAINTS ALL IMMEDIATE');
          }),
          /program\.actNotWhole/u,
        );
        assert.equal(await count(), before);
        assert.equal((await change(made, 2, 'Old key')).status, 401);
      } finally {
        again.key = (await app.newKey(app)).key;
      }
    });

    await t.test('taken further by a person, it is theirs', async () => {
      const finished = await app.invoke('custom_zibbet_action_finish', {
        recordId: made,
        expectedRevision: 2,
      });
      assert.equal(finished.outcome, 'succeeded');
      const { status, body } = await change(made, 3, 'Too late');
      assert.equal(status, 409, JSON.stringify(body));
      assert.match(body.error!, /needs a person’s yes/u);
    });

    await t.test('a field that came later waits for a yes', async () => {
      await app.goLive({
        kind: 'addField',
        entity: ZIBBET,
        field: { label: 'Telephone', type: 'text' },
      });
      const call = (key: string) =>
        make(key, {
          values: {
            [field('name')]: 'Hazel',
            [field('telephone')]: '555-0100',
          },
        });
      const before = await call('Hazel');
      assert.equal(before.status, 409, JSON.stringify(before.body));
      assert.equal((await make('Hazel-two')).status, 200, 'the rest goes on');
      assert.equal(await choose(), 'needsPasskey');
      await sign();
      assert.equal((await call('Hazel')).status, 200);
    });

    await t.test(
      'an order with its number and its price, as ours have',
      async () => {
        // Made in Customize; what the shipped application has no order of (loom-orders.ts).
        await app.goLive(LOOM_ORDERS);
        const own = (name: string) => `${NS}permission.${name}`;
        const types = [
          'item',
          'party',
          'price_list',
          'price_list_assignment',
          'price_list_entry',
          ORDER,
          ORDER_LINE,
        ];
        const acts = [`${ORDER}_create`, `${ORDER_LINE}_create`];
        const role = (choices: readonly string[]) => ({
          kind: 'saveStaffRole',
          role: {
            roleKey: 'shop-app',
            label: 'Shop app',
            applicationPermissions: [
              ...types.map((type) => own(`${type}_read`)),
              ...acts.map(own),
            ].sort(),
            choices,
          },
        });
        await app.member(
          app.owner,
          await app.role([
            ...types.map(
              (type) => [own(`${type}_read`), `${NS}entity.${type}`] as const,
            ),
            ...types.slice(0, 5).map(sharedRead),
            ...acts.map(
              (one) =>
                [
                  own(one),
                  `${NS}entity.${one.replace('_create', '')}`,
                ] as const,
            ),
            [own(`${ORDER}_action_end`), `${NS}entity.${ORDER}`] as const,
          ]),
          null,
        );
        // This customer's price stands on a list of its own, for this item.
        const list = await app.create(
          'price_list',
          {
            code: 'LOOM',
            name: 'Loom list',
            currency: 'CAD',
            priority: '10',
            status: `${NS}option.price_list_status_active`,
          },
          {},
          false,
        );
        await app.create(
          'price_list_entry',
          { item_id: app.item, minimum_quantity: '1', unit_price: '7.77' },
          { price_list: list.recordId },
          false,
        );
        await app.create(
          'price_list_assignment',
          { party_id: app.customer },
          { price_list: list.recordId },
          false,
        );
        const day = '2026-12-28';
        const order = (key: string, customer: string | null = app.customer) =>
          send({
            act: `${NS}operation.${ORDER}_create`,
            key,
            values: {
              [orderField('mark')]: 'Blue',
              [orderField('currency')]: 'CAD',
              [orderField('order_date')]: day,
            },
            links: customer ? { [CUSTOMER]: customer } : {},
          });
        const line = (key: string, above: string, more: object = {}) =>
          send({
            act: `${NS}operation.${ORDER_LINE}_create`,
            key,
            values: {
              [lineField('line_number')]: '1',
              [lineField('quantity')]: '2',
              ...more,
            },
            links: { [PARENT]: above, [ITEM]: app.item },
          });

        // Without the lists that all companies share a line would get another price
        // in silence: it asks. (A role that lacks one of them whole is refused in
        // Customize.)
        await app.goLive(role(['app', 'appAlone']));
        assert.equal(await choose('Shop app'), 'needsPasskey');
        const narrow = await sign();
        assert.match(narrow, /"itAsksAPersonFor":"[^"]*line/iu);
        // Nor may it name a customer of a list that it may not read.
        assert.equal((await order('order-0000')).status, 422);
        const first = await order('order-0001', null);
        assert.equal(first.status, 200, JSON.stringify(first.body));
        const asks = await line('line-00001', first.body.record!);
        assert.equal(asks.status, 409, JSON.stringify(asks.body));

        await app.goLive(role(['app', 'appAlone', 'appShared']));
        assert.equal(await choose('Shop app'), 'needsPasskey');
        const wide = await sign();
        const second = await order('order-0002');
        const priced = await line('line-00002', second.body.record!);
        assert.equal(priced.status, 200, JSON.stringify(priced.body));
        // What a colleague gets for the same order and the same line.
        const byHand = await app.create(
          ORDER,
          { mark: 'Blue', order_date: day, currency: 'CAD' },
          { customer: app.customer },
        );
        const lineByHand = await app.create(
          ORDER_LINE,
          { line_number: '1', quantity: '2' },
          { parent: byHand.recordId, item: app.item },
        );
        const stored = async (type: string, id: string) => {
          const { rows } = await pool.query<{ row: Record<string, unknown> }>(
            `SELECT to_jsonb(r) AS row FROM ${await tableOf(type)} r WHERE record_id=$1`,
            [id],
          );
          return rows[0]!.row;
        };
        const of = async (type: string, name: string) =>
          (
            await pool.query<{ c: string }>(
              `SELECT c->>'physicalName' AS c FROM jsonb_array_elements(north_star_internal.connection_release_storage($1,$2)->'entities') e,
               LATERAL jsonb_array_elements(e->'columns') c WHERE e->>'entityId'=$3 AND c->>'canonicalFieldId'=$4`,
              [
                tenant,
                app.environment,
                `${NS}entity.${type}`,
                `${NS}field.${name}`,
              ],
            )
          ).rows[0]!.c;
        const number = await of(ORDER, `${ORDER}_number`);
        const numbers = await Promise.all(
          [first.body.record!, second.body.record!, byHand.recordId].map(
            async (id) =>
              Number(
                /-(\d+)$/u.exec(String((await stored(ORDER, id))[number]))![1],
              ),
          ),
        );
        assert.deepEqual(numbers, [
          numbers[0],
          numbers[0]! + 1,
          numbers[0]! + 2,
        ]);
        const mine = await stored(ORDER_LINE, priced.body.record!);
        const theirs = await stored(ORDER_LINE, lineByHand.recordId);
        for (const name of ['price', 'price_looked_up', 'price_comes_from']) {
          const column = await of(ORDER_LINE, `${ORDER_LINE}_${name}`);
          assert.equal(mine[column], theirs[column], name);
          if (name === 'price') assert.equal(Number(mine[column]), 7.77);
        }
        // Another company's order is as one that is not there.
        const other = await app.create(
          ORDER,
          { mark: 'Blue', order_date: day, currency: 'CAD' },
          { customer: app.customer },
          true,
          randomUUID(),
          app.secondCompany,
        );
        const strange = await line('line-00003', other.recordId);
        assert.equal(strange.status, 422, JSON.stringify(strange.body));
        assert.deepEqual(await line('line-00006', randomUUID()), strange);
        // Where a price comes from is the platform's to say: no app is signed for it.
        const cheap = await line('line-00004', second.body.record!, {
          [lineField('price_comes_from')]: 'Agreed on the phone',
        });
        assert.equal(cheap.status, 409, JSON.stringify(cheap.body));
        // The price itself it may give in a draft, where the owner signed that
        // field: it is marked as typed over the list, with the list's own price
        // beside it, for whoever takes the order further.
        assert.match(wide, /"itDoesAlone":"[^"]*Lines create \([^)]*Price/u);
        const given = await line('line-00010', second.body.record!, {
          [lineField('price')]: '0.01',
        });
        assert.equal(given.status, 200, JSON.stringify(given.body));
        const itself = await stored(ORDER_LINE, given.body.record!);
        const column = (name: string) =>
          of(ORDER_LINE, `${ORDER_LINE}_${name}`);
        assert.deepEqual(
          [
            Number(itself[await column('price')]),
            Number(itself[await column('price_looked_up')]),
            itself[await column('price_comes_from')],
          ],
          [0.01, 7.77, 'Typed over: Price list “LOOM”'],
          'a price that an app gave stands there as if it came from the list',
        );
        // An order that a colleague typed, and one of its own that a colleague changed.
        const typed = await line('line-00007', byHand.recordId);
        assert.equal(typed.status, 409, JSON.stringify(typed.body));
        const third = (await order('order-0003')).body.record!;
        assert.equal((await line('line-00008', third)).status, 200);
        await app.create(
          ORDER_LINE,
          { line_number: '2', quantity: '1' },
          { parent: third, item: app.item },
        );
        const touched = await line('line-00009', third);
        assert.equal(touched.status, 409, JSON.stringify(touched.body));
        // Who adds a line did not check the order, so the word stays. But a part
        // of it is theirs now: Undo leaves it.
        const unchecked = await app.app.runtime.entry.run(
          { headers: OWNER },
          (view) =>
            app.app.runtime.appUnchecked(view, `${NS}entity.${ORDER}`, third),
        );
        assert.match(unchecked ?? '', /Nobody has checked it/u);
        await takeReadyList(app, PROGRAM_SOURCES.did);
        await seatTheOwner(app);
        const did = pressedList(app, `${NS}surface.custom_what_apps_did_list`);
        const all = await did.rows('All');
        const undo = async (record: string) => {
          const row = all.find(({ recordId }) => recordId === record)!;
          return (await did.review('undoAppAct', row.rowId)).says;
        };
        assert.match(
          await undo(third),
          /Somebody worked on this record since/u,
        );
        assert.match(await undo(first.body.record!), /The record is put away/u);
        // Once a person ended the draft, its lines are theirs.
        const ended = await app.invoke(`${ORDER}_action_end`, {
          recordId: second.body.record!,
          expectedRevision: 1,
        });
        assert.equal(ended.outcome, 'succeeded');
        const late = await line('line-00005', second.body.record!);
        assert.equal(late.status, 409, JSON.stringify(late.body));
      },
    );
  });
});
