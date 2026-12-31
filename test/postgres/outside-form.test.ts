// postgres-suite: postgres-923 (estimate 40 s)
/**
 * OUTSIDE-1-C6, "Ask outside" (migration `outside_form`): what an owner signs
 * holds the forms of the pages whole, and one that differs waits while the pages
 * stay. On the real logins; the record types are made up in the test. The
 * passkey itself is asked in `outside-door-clicks`.
 */
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  doorWorld,
  outcomeOf,
  type DoorWorld,
} from '../helpers/outside-door-world.js';
import {
  act,
  asks,
  askZibbet,
  companyWith,
  entity,
  field,
  filled,
  formOf,
  link,
  pageOfForm,
  releasedStorage,
  type Json,
} from '../helpers/outside-form-design.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

let database: Promise<EphemeralPostgres>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('outside-form', async (opened) => {
      const client = await opened.pool.connect();
      try {
        await runMigrations(client, await loadMigrations('db/migrations'));
      } finally {
        client.release();
      }
      resolve(opened);
      await new Promise<void>((done) => {
        finish = done;
      });
    }).catch(reject);
  });
});
after(async () => {
  finish();
  await finished;
});

const TITLE = 'Ask for a gadget';
const base = [
  asks(filled('note')),
  askZibbet({ step: act('zibbet_action_take_it_on') }),
  pageOfForm(TITLE, ['form', 'dates', 'basket']),
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: 'Our gadgets',
    parts: [`cards ${(now.outsideViews as { viewId: string }[])[0]!.viewId}`],
  }),
];
const design = (...more: readonly unknown[]): Json => {
  const made = companyWith(...base, ...more);
  assert.equal(made.said, null);
  return made.design;
};
const change = (more: Json) => (now: Json) => ({
  ...askZibbet({ step: act('zibbet_action_take_it_on'), ...more })(now),
  form: formOf(now, TITLE).formId,
});
const formTest = (name: string, run: (w: DoorWorld) => Promise<void>) =>
  test(name, async () => {
    const { pool, connection } = await database;
    const w = await doorWorld(pool, connection, {
      design: design(),
      storage: releasedStorage(base),
    });
    try {
      await w.live(design());
      await w.word(true);
      assert.equal(await w.worker(), 1);
      await run(w);
    } finally {
      await w.end();
    }
  });
/** The kinds of what goes out by a door now. */
const goes = async (w: DoorWorld, door: string) =>
  Object.keys((await w.goesOut(door)) ?? {}).map((key) => key.split(' ')[0]);
const form = async (w: DoorWorld, door: string) =>
  (await goes(w, door)).includes('form');
const leftOut = async (w: DoorWorld) =>
  (await w.shown())!.door!.leftOut.map(({ label, why }) => [label, why]);

formTest('the owner reads the form whole, and one yes opens it', async (w) => {
  const door = await w.prepare();
  const { terms } = await w.desk.review(w.ana, w.west, door);
  const [said] = (terms as { targets: Record<string, string>[] }).targets;
  assert.match(
    said!.whatPeopleCanSend!,
    /^“Ask for a gadget” lets people nobody knows send one new Zibbet, in the stage “Asked”\..*They fill in: Name, which must be there, Phone, Begins, Ends, Note, which must be there\..*It asks what “Take it on” asks, and does not do it: a person of the company does\./u,
  );
  assert.match(said!.pages!, /the form “Ask for a gadget”/u);
  await w.apply(await w.issue(w.ana, door));
  assert.equal(await form(w, door), true);
  assert.deepEqual(await leftOut(w), []);
});

formTest(
  'a form that differs waits for a new yes, and the pages stay',
  async (w) => {
    const door = await w.open();
    const shows = async () =>
      Object.keys((await w.goesOut(door))!).filter((key) =>
        /^page \S+$/u.test(key),
      ).length;
    for (const [what, ...more] of [
      ['the form itself', change({ days: '91' })],
      [
        'what the action it names asks',
        asks({
          kind: 'linkedHereIn',
          link: link('plonk_zibbet'),
          states: ['Agreed'],
          whenNone: 'allow',
        }),
      ],
      ['a field the action asks for as well', asks(filled('reason'))],
      [
        'what the action asks for with its press (CHANGE-ACT)',
        {
          kind: 'extendLifecycle',
          entity: entity('zibbet'),
          states: [],
          transitions: [],
          asking: [
            {
              action: 'Take it on',
              asks: [field('zibbet_reason')],
              mustFill: [field('zibbet_reason')],
            },
          ],
        },
      ],
    ] as const) {
      await w.live(design(...more));
      assert.equal(await w.worker(), 1);
      assert.equal(await form(w, door), false, `outside-c6-waits ${what}`);
      assert.equal(await shows(), 2, 'a page went with the form');
      assert.ok((await goes(w, door)).includes('view'));
      assert.deepEqual(await leftOut(w), [[TITLE, 'waits']]);
      // As it was signed it is there again: nothing of it was taken off.
      await w.live(design());
      assert.equal(await w.worker(), 1);
      assert.equal(await form(w, door), true, what);
    }
    await w.live(design(change({ days: '91' })));
    await w.worker();
    const next = await w.open();
    assert.equal(await form(w, next), true);
    // Taken off and put back: that needs a yes of its own.
    await w.live(
      design(change({ days: '91' }), (now: Json) => ({
        kind: 'declareOutsidePage',
        audience: 'everyone',
        page: (now.outsidePages as { pageId: string; title: string }[]).find(
          ({ title }) => title === `Page of ${TITLE}`,
        )!.pageId,
        parts: [],
      })),
    );
    await w.worker();
    assert.equal(await form(w, next), false);
    await w.live(design(change({ days: '91' })));
    await w.worker();
    assert.equal(await form(w, next), false);
  },
);

formTest(
  'nobody opens to strangers what they may not do themselves',
  async (w) => {
    const door = await w.open();
    assert.equal((await w.door(door)).dark, null);
    const right = 'northstar.app:permission.custom_zibbet_lines_create';
    await w.policy(
      `DELETE FROM platform.current_policy_permission_grants g USING platform.current_policy_roles r
      WHERE (g.tenant_id,g.environment_id)=($1,$2) AND r.role_id=g.role_id AND r.role_key='staff-owner' AND g.permission_id=$3`,
      right,
    );
    assert.deepEqual(
      [(await w.door(door)).state, (await w.door(door)).reason],
      ['suspended', 'right'],
      'outside-c6-right',
    );
    assert.equal(await outcomeOf(w.prepare()), 'outside.notHeld');
  },
);

formTest('a form that no page shows goes out by nothing', async (w) => {
  const door = await w.open();
  const out = Object.keys((await w.goesOut(door))!);
  const key = out.find((one) => one.startsWith('form '))!;
  const { rows } = await w.admin.query<{ item: string; why: string | null }>(
    `SELECT s.item, s.why FROM platform.outside_doors d, north_star_internal.outside_sorted(
        d.signed - (SELECT array_agg(k) FROM jsonb_object_keys(d.signed) k WHERE d.signed #>> ARRAY[k,'kind'] = 'asks'),
        '{}', d.signed, '{}', platform.document_storage(d.tenant_id, d.environment_id)) s
      WHERE d.door_id=$1 AND s.item=$2`,
    [door, key],
  );
  assert.deepEqual(rows, [{ item: key, why: 'waits' }], 'outside-c6-no-page');
});
