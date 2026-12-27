/**
 * LOST-SAYS-1, part 7: one order of locks for all that is done to one hire: a
 * report, its undo, Generate, Issue, Return and an exchange. A third connection
 * holds one lock, so both presses are seen to wait by the database before it
 * lets go: no race, and PostgreSQL ends nobody.
 */
import assert from 'node:assert/strict';

import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/storage.js';
import type { PoolClient } from 'pg';

import { lockFollows } from '../../packages/postgres-provider/src/record-follows-host.js';
import { lockStepCharges } from '../../packages/postgres-provider/src/step-charges-lock.js';
import {
  generationsOf,
  lockStepKeys,
  type ListedStep,
} from '../../packages/postgres-provider/src/step-locks.js';
import { withModuleRuntimeRole } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { COMPANY } from '../agent/agent-world.js';

import { deadlocks } from './lost-of-several.js';
import { LOSS, REPORT, UNDO } from './lost-of-several-steps.js';
import { at } from './lost-unit-world.js';
import type { Locks } from './lost-of-several-locks.js';
import { entity, relation } from './proof-world.js';
import { CHARGE, FOUND } from './says-locks-steps.js';
import { INVOICE, ORDER, PUMP, UNIT, severalUnits } from './several-units.js';
import {
  anyoneWaits,
  holdRecord,
  untilItWaits,
  untilTheyWait,
} from './two-connections.js';

interface LockCase {
  readonly name: string;
  readonly run: (locks: Locks) => Promise<void>;
}
/** The physical table of a record type. */
const tableOf = async ({ w }: Locks, type: string, recordId: string) => {
  const { rows } = await w.pool.query<{ name: string }>(
    `SELECT ent->>'physicalTableName' AS name FROM platform.active_release_pointers p,
        jsonb_array_elements(north_star_internal.inventory_stock_plan(p.tenant_id,p.environment_id,p.release_id)->'entities') ent
      WHERE ent->>'entityId'=$1 LIMIT 1`,
    [entity(type)],
  );
  assert.ok(rows[0], `${type} of ${recordId}`);
  return rows[0].name;
};
/** The company's own row, as whoever makes a record holds it, under the role
 * of whoever asks. */
export const holdCompany = async (locks: Locks, client: PoolClient) => {
  const companies = await tableOf(locks, 'legal_entity', COMPANY);
  const { rowCount } = await client.query(
    `SELECT FROM north_star_module."${companies}" WHERE record_id=$1 FOR NO KEY UPDATE`,
    [COMPANY],
  );
  assert.equal(rowCount, 1, 'the company');
};
/** What each came to: 'done', or the words or code it was refused with. */
export const ends = (press: Promise<unknown>) =>
  press.then(
    () => 'done',
    (error: unknown) =>
      `${String((error as { code?: unknown }).code)} ${JSON.stringify((error as { details?: unknown }).details ?? {})} ${String((error as Error).message)}`,
  );

/** Both start while `hold` is held; both wait; then it is let go. */
async function together(
  locks: Locks,
  hold: { readonly type: string; readonly recordId: string },
  first: () => Promise<unknown>,
  second: () => Promise<unknown>,
): Promise<readonly [string, string]> {
  const { w, writer } = locks;
  const table = await tableOf(locks, hold.type, hold.recordId);
  const before = await deadlocks(w);
  const holder = await writer();
  await holder.step((c) => holdRecord(c, table, hold.recordId, 'FOR UPDATE'));
  const one = first();
  one.catch(() => undefined);
  await untilItWaits(anyoneWaits(w.pool), one);
  const two = second();
  two.catch(() => undefined);
  await untilTheyWait(w.pool, 2);
  await holder.commit();
  const answers = [await ends(one), await ends(two)] as const;
  // The counter is written a moment after a backend ended a circle.
  await w.pool.query('SELECT pg_stat_clear_snapshot(), pg_sleep(1.1)');
  assert.equal(await deadlocks(w), before, answers.join(' | '));
  return answers;
}
const lossesOf = async ({ w }: Locks, order: string) =>
  (
    await w.world.list(`northstar.app:query.${LOSS}_list`, {
      parentScope: {
        recordId: order,
        relationId: relation(`${LOSS}_parent`),
      },
    })
  )
    .map(({ recordId }) => recordId)
    .sort();

export const CROSSING_CASES: readonly LockCase[] = [
  {
    name: 'an undo holds no row of the order while it waits for the line it takes off: beside a report nobody is ended',
    async run(locks) {
      const { s, w, day } = locks;
      // The third one is another product: the two share no stock key.
      const other = await severalUnits(
        w,
        '5',
        new Date(Date.now() - 6 * 86_400_000).toISOString(),
        '-OTHER',
      );
      const o = await s.out(
        at(-5),
        [at(5), at(5), at(5)],
        undefined,
        {},
        {
          2: other,
        },
      );
      await w.clock(Date.now());
      const [a, b, c] = o.units;
      const charge = async (line: string) => {
        const reviewed = await s.review(CHARGE, line, s.lostOn(day(-3)));
        assert.ok(reviewed.grant, s.said(reviewed));
        const known = await lossesOf(locks, o.id);
        await s.confirm(CHARGE, reviewed);
        return (await lossesOf(locks, o.id)).find((id) => !known.includes(id))!;
      };
      const lines = [
        { unit: a!, loss: await charge(a!.line) },
        { unit: b!, loss: await charge(b!.line) },
      ].sort((x, y) => (x.loss < y.loss ? -1 : 1));
      const [low, high] = lines;
      const undone = await s.review(FOUND, low!.unit.line);
      const reported = await s.review(CHARGE, c!.line, s.lostOn(day(-3)));
      assert.ok(undone.grant, s.said(undone));
      assert.ok(reported.grant, s.said(reported));
      // The report holds the lower line and waits for the higher one, with the
      // order still to come; the undo wants the lower one.
      const answers = await together(
        locks,
        { type: LOSS, recordId: high!.loss },
        () => s.confirm(CHARGE, reported),
        () => s.confirm(FOUND, undone),
      );
      assert.equal(answers[0], 'done');
      if (answers[1] !== 'done') {
        const again = await s.review(FOUND, low!.unit.line);
        assert.ok(again.grant, s.said(again));
        await s.confirm(FOUND, again);
      }
      assert.equal(await w.state(UNIT, low!.unit.line), 'agreed');
      assert.equal(await w.state(UNIT, c!.line), 'charged');
      assert.equal((await lossesOf(locks, o.id)).length, 2);
    },
  },
  {
    name: 'an undo takes the diary of the unit before the unit: beside a later booking that is cancelled nobody is ended',
    async run(locks) {
      const { s, w, day } = locks;
      const o = await s.out(at(-5), [at(1), at(5)]);
      const [a] = o.units;
      await w.clock(Date.now());
      const later = await s.order(s.customer, 'Later');
      const line = await later.unit(at(6), at(8));
      await later.move('agree');
      await line.move('agree');
      await line.hold(a!.pump);
      await line.confirm();
      const reviewed = await s.review(CHARGE, a!.line, s.lostOn(day(-3)));
      assert.ok(reviewed.grant, s.said(reviewed));
      await s.confirm(CHARGE, reviewed);
      const undone = await s.review(FOUND, a!.line);
      assert.ok(undone.grant, s.said(undone));
      // The cancel holds the diary and waits for its own line; the unit's row
      // comes after that.
      const answers = await together(
        locks,
        { type: UNIT, recordId: line.line },
        () => line.cancel(),
        () => s.confirm(FOUND, undone),
      );
      if (answers[1] !== 'done') {
        const again = await s.review(FOUND, a!.line);
        assert.ok(again.grant, s.said(again));
        await s.confirm(FOUND, again);
      }
      assert.equal(await w.state(UNIT, a!.line), 'agreed');
      assert.equal(await w.state(PUMP, a!.pump), 'available');
    },
  },
];

/** The storage of the release that serves, as its own artifacts hold it. */
export const storageOf = async ({ w, scope }: Pick<Locks, 'w' | 'scope'>) =>
  JSON.parse(
    (
      await w.pool.query<{ plan: string }>(
        `SELECT convert_from(blob.canonical_bytes,'UTF8') AS plan
           FROM platform.active_release_pointers p
           JOIN platform.tenant_release_projection_links projection USING (tenant_id,environment_id,release_id)
           JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
           JOIN platform.release_artifact_blobs blob ON blob.content_hash=chunk.chunk_hash AND blob.artifact_kind='projectionChunk'
          WHERE p.tenant_id=$1 AND projection.projection_family_id='northstar.compiler:projection-family.storage-target'`,
        [scope[0]],
      )
    ).rows[0]!.plan,
  ) as StorageTargetPayloadV1;

/** A list that brings two linked bookings back and drafts the charges of its
 * own record. No form of today drafts it for a hire, so the locks are taken by
 * the product's own functions, step by step. */
export const FOLLOWED_CASES: readonly LockCase[] = [
  {
    name: 'a list with followers and one without take the charges before the diaries: at once, and nobody is ended',
    run: async (locks) => {
      const { s, w, writer } = locks;
      const o = await s.out(at(-5), [at(5), at(5)]);
      await w.clock(Date.now());
      const [first, last] = o.units
        .map(({ line }) => line)
        .sort((x, y) => (x < y ? -1 : 1));
      const storage = await storageOf(locks);
      const before = await deadlocks(w);
      await w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        async (view) => {
          const scope = {
            tenantId: view.tenantId,
            environmentId: view.environmentId,
          };
          const steps = [
            ...[first!, last!].map((targetRecordId, at) => ({
              compiled: {
                stepId: `northstar.docgen:step.back_${String(at)}`,
                operationId: `northstar.app:operation.${UNIT}_pump_return`,
                targetEntityId: entity(UNIT),
              },
              reviewed: { targetRecordId },
            })),
            {
              compiled: {
                stepId: 'northstar.docgen:step.charges',
                operationId: `northstar.app:operation.${ORDER}_billing_generate`,
                targetEntityId: entity(ORDER),
                operationKind: 'action',
                acts: 'billTime',
              },
              reviewed: { targetRecordId: o.id },
            },
          ] as unknown as readonly ListedStep[];
          const charges = (client: PoolClient) => () =>
            lockStepCharges(client, storage, view, scope, COMPANY, steps);
          const none = () => Promise.resolve();
          // The later diary is held, so whoever takes diaries stops half-way.
          const holder = await writer();
          await holder.step((c) =>
            c.query('SELECT platform.lock_record_allocations($1,$2)', [
              entity(UNIT),
              last,
            ]),
          );
          const [followed, plain] = [await writer(), await writer()];
          const one = followed.step((client) =>
            lockFollows(
              { client, storage, view } as never,
              {
                operationId: `northstar.app:operation.${ORDER}_action_close`,
                company: COMPANY,
                records: [],
                named: [],
                entries: [],
                steps,
                customers: [],
              },
              none,
              undefined,
              [],
              charges(client),
            ),
          );
          one.catch(() => undefined);
          await untilItWaits(anyoneWaits(w.pool), one);
          const two = plain.step((client) =>
            lockStepKeys(
              client,
              storage,
              view,
              scope,
              COMPANY,
              steps,
              `northstar.app:operation.${ORDER}_action_close`,
              none,
              [],
              [],
              charges(client),
            ),
          );
          two.catch(() => undefined);
          await untilTheyWait(w.pool, 2);
          await holder.commit();
          await one;
          await followed.commit();
          await two;
          await plain.commit();
        },
      );
      await w.pool.query('SELECT pg_sleep(1.1)');
      assert.equal(await deadlocks(w), before);
    },
  },
  {
    name: 'a list that makes a record takes the diary of its unit before the company, as one with followers does: at once, and nobody is ended',
    run: async (locks) => {
      const { s, w, writer } = locks;
      const o = await s.out(at(-5), [at(5)]);
      const { pump } = o.units[0]!;
      await w.clock(Date.now());
      const storage = await storageOf(locks);
      const before = await deadlocks(w);
      const company = (client: PoolClient) => () => holdCompany(locks, client);
      const diary = (client: PoolClient) => () =>
        client.query('SELECT platform.lock_record_allocations($1,$2)', [
          entity(PUMP),
          pump,
        ]);
      await w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        async (view) => {
          const makes = generationsOf(view).find(
            ({ target }) => target.kind === 'create',
          );
          assert.ok(makes, 'an action makes a record');
          const steps = [
            {
              compiled: {
                stepId: 'northstar.docgen:step.makes',
                operationId: makes.operationId,
                targetEntityId: makes.sourceEntityId,
                operationKind: 'action',
              },
              reviewed: { targetRecordId: o.id },
            },
          ] as unknown as readonly ListedStep[];
          // Whoever takes the diary stops there; what they hold by then, and
          // want next, is what may cross.
          const holder = await writer();
          await holder.step((c) => diary(c)());
          const [followed, plain] = [await writer(), await writer()];
          const one = followed.step((client) =>
            lockFollows(
              { client, storage, view } as never,
              {
                operationId: `northstar.app:operation.${ORDER}_action_close`,
                company: COMPANY,
                records: [],
                named: [],
                entries: [],
                steps: [],
                customers: [],
              },
              company(client),
              async () => {
                await diary(client)();
                return () => Promise.resolve();
              },
            ),
          );
          one.catch(() => undefined);
          await untilItWaits(anyoneWaits(w.pool), one);
          const two = plain.step((client) =>
            lockStepKeys(
              client,
              storage,
              view,
              { tenantId: view.tenantId, environmentId: view.environmentId },
              COMPANY,
              steps,
              `northstar.app:operation.${ORDER}_action_close`,
              () => withModuleRuntimeRole(client, company(client)),
              [],
              [],
              undefined,
              () =>
                Promise.resolve([{ entityId: entity(PUMP), recordId: pump }]),
            ),
          );
          two.catch(() => undefined);
          await untilTheyWait(w.pool, 2);
          await holder.commit();
          // One that was refused lets go too, or the other one waits for ever.
          const ended = await Promise.all([
            ends(one.finally(() => followed.commit())),
            ends(two.finally(() => plain.commit())),
          ]);
          assert.deepEqual(ended, ['done', 'done']);
        },
      );
      await w.pool.query('SELECT pg_stat_clear_snapshot(), pg_sleep(1.1)');
      assert.equal(await deadlocks(w), before);
    },
  },
];

/** The six presses on one hire, each on a unit of its own. */
const PRESSES = [
  'report',
  'undo',
  'generate',
  'issue',
  'return',
  'exchange',
] as const;
type Press = (typeof PRESSES)[number];

export const PAIR_CASES: readonly LockCase[] = PRESSES.flatMap((one, k) =>
  PRESSES.slice(k + 1).map((two) => ({
    name: `${one} beside ${two} on one hire: nobody is ended, and each is done once`,
    run: (locks: Locks) => pair(locks, one, two),
  })),
);

async function pair(locks: Locks, one: Press, two: Press): Promise<void> {
  const { s, w, day } = locks;
  const asked = new Set<Press>([one, two]);
  // Each press has a unit of its own; one more was billed before.
  const names = [
    ...PRESSES.filter(
      (name) => asked.has(name) && !['generate', 'issue'].includes(name),
    ),
    ...(asked.has('issue') ? (['issue'] as const) : []),
    ...(asked.has('generate') ? (['generate'] as const) : []),
  ];
  // One more goes on, so the order is never done.
  const o = await s.out(
    at(-5),
    [...names, 'goes on'].map(() => at(5)),
  );
  const of = (name: Press) => o.units[names.indexOf(name)]!;
  const now = () => w.clock(Date.now());
  await now();
  const dayAgo = () => new Date(Date.now() - 86_400_000).toISOString();
  // Before that draft: a report issues every draft of the hire.
  if (asked.has('undo')) await s.report(of('undo').line, day(-4));
  // A bill of a unit that came back, still a draft, where one is issued.
  let bill = '';
  if (asked.has('issue')) {
    await of('issue').back(dayAgo());
    const known = new Set((await s.bills()).map(({ id }) => id));
    assert.equal(await w.generate(ORDER, o.id), 'succeeded');
    bill = (await s.bills()).find(({ id }) => !known.has(id))!.id;
  }
  if (asked.has('generate')) {
    await now();
    await of('generate').back(dayAgo());
  }
  const undone = asked.has('undo')
    ? await s.review(UNDO, of('undo').line)
    : null;
  const reported = asked.has('report')
    ? await s.review(REPORT, of('report').line, s.lostOn(day(-3)))
    : null;
  for (const reviewed of [undone, reported])
    if (reviewed) assert.ok(reviewed.grant, s.said(reviewed));
  const spare = asked.has('exchange') ? await s.pump(`X-${o.id}`) : '';
  const told = async (press: Promise<string>) => {
    const answer = await press;
    if (answer !== 'succeeded') throw new Error(answer);
  };
  const press: Record<Press, () => Promise<unknown>> = {
    report: () => s.confirm(REPORT, reported!),
    undo: () => s.confirm(UNDO, undone!),
    generate: () => told(w.generate(ORDER, o.id)),
    issue: () => told(w.issue(INVOICE, bill, day(0))),
    return: () => now().then(() => of('return').back()),
    exchange: () => now().then(() => of('exchange').exchange(spare)),
  };
  const answers = await together(
    locks,
    { type: ORDER, recordId: o.id },
    press[one],
    press[two],
  );
  // Whoever read a hire that changed meanwhile reads it again, once.
  for (const [k, name] of [one, two].entries()) {
    if (answers[k] === 'done') continue;
    // A report bills the draft that stood, so there is nothing left to issue.
    if (name === 'issue' && (await w.state(INVOICE, bill)) === 'open') continue;
    if (name === 'report') await s.report(of('report').line, day(-3));
    else if (name === 'undo') await s.undo(of('undo').line);
    else await press[name]();
  }
  assert.equal(await s.losses(o.id), asked.has('report') ? 1 : 0);
  if (asked.has('undo'))
    assert.equal(await w.state(UNIT, of('undo').line), 'agreed');
  if (asked.has('report')) {
    assert.equal(await w.state(UNIT, of('report').line), 'lost');
    assert.deepEqual(await s.cents(of('report').line), ['27000']);
  }
  if (asked.has('issue')) assert.equal(await w.state(INVOICE, bill), 'open');
  // Whoever was billed, was billed once.
  for (const { line } of o.units)
    assert.ok((await s.cents(line)).length <= 1, line);
}
