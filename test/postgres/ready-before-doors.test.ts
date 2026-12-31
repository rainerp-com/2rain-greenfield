// postgres-suite: postgres-807 (estimate 120 s)
/**
 * CLOSE-LIST-1 on PostgreSQL: the engines that keep the evidence of a press
 * themselves ask its lists as well. Taking parts from stock, confirming a booking
 * and starting a clock each wait for a company's own list of chores; what was
 * refused moved nothing, and the same press again tells its first answer. So do
 * the presses of the ledger that come through the common door: posting a journal,
 * the recognition run and its undo.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import pg from 'pg';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { duringPress } from '../../packages/runtime/src/ready-before-press.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  COMPANY,
  withAgentWorlds,
  type AgentWorld,
} from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  bookingRuleBase,
  statusValue,
} from '../helpers/booking-rule-fixture.js';
import { fabricationAuthored, STEP, WORK } from '../helpers/clocks-fixture.js';
import { clocksWorld } from '../helpers/clocks-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import { REVERSE, RUN, withJobMonths } from '../helpers/job-months-world.js';
import { applied, patch } from '../helpers/line-host-fixture.js';
import {
  ISSUE,
  MANAGER,
  prepareLineStockWorld,
} from '../helpers/line-stock-world.js';
import { NS, type Json } from '../helpers/monthly-books-designs.js';
import {
  applicationFromFixture,
  openItemAuthored,
} from '../helpers/open-item-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import {
  CHORE,
  choreList,
  kilnTypes,
  notDoneYet,
  readyBefore,
  tabOf,
} from '../helpers/ready-before-world.js';
import { GET_SCOPE, readApp } from '../helpers/time-totals-fixture.js';

const chores = [...kilnTypes(), notDoneYet];
/** This design with the chores, and one press that waits for them. */
function waiting(authored: Json, press: string, more: Json = {}): Json {
  const typed = applied(authored, chores.map(patch));
  return applied(typed, [
    patch(
      readyBefore(
        press,
        choreList,
        tabOf(typed, choreList, 'Not done yet'),
        more,
      ),
    ),
  ]);
}
const released = (authored: Json, base: Json) => {
  authored.package = base.package;
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
};
const refusal = async (work: Promise<unknown>): Promise<string> => {
  try {
    return `went through: ${JSON.stringify(await work)}`;
  } catch (error) {
    return String((error as Error).message);
  }
};
const TAB = `${NS}:list_view.custom_${CHORE}_list_not_done_yet`;
const HELD = /Kiln chore: Not done yet: 1 open \(Sweep\)/u;
type World = Pick<AgentWorld, 'create' | 'invoke'>;
const chore = (world: World) => world.create(CHORE, { name: 'Sweep' });
const done = async (world: World, one: { recordId: string }) => {
  const { outcome } = await world.invoke(`${CHORE}_action_do`, {
    recordId: one.recordId,
    expectedRevision: 1,
  });
  assert.equal(outcome, 'succeeded');
};
const answers = async (pool: pg.Pool, press: string) =>
  (
    await pool.query<{ said: string }>(
      `SELECT concat_ws(' | ', open_rows, reason) AS said FROM platform.ready_before_answers
        WHERE operation_id LIKE '%' || $1 ORDER BY recorded_at`,
      [press],
    )
  ).rows.map(({ said }) => said);

test('parts are not taken from stock while the list is open', async () => {
  await withEphemeralPostgres('ready-stock', async ({ connection, pool }) => {
    const w = await prepareLineStockWorld(connection, pool, 'ready-stock');
    try {
      // One change, as a person makes it who has the whole of it in mind.
      await w.ship({
        kind: 'changeSet',
        patches: [
          ...chores,
          readyBefore(ISSUE.split('operation.')[1]!, choreList, TAB, {
            past: 'yes',
          }),
        ],
      });
      const { recordId } = await w.order('RP-1', [
        { description: 'Hose', qty: '2', item: w.item, price: '85' },
      ]);
      const slipOf = async (order: string) => {
        assert.equal((await w.take(order)).outcome, 'succeeded');
        return (await w.slips(order)).at(-1)!.id;
      };
      const slip = await slipOf(recordId);
      const one = await chore(w.world);
      const before = await w.onHand();
      assert.match(await refusal(w.review(slip).then((r) => w.post(r))), HELD);
      assert.equal(await w.onHand(), before);
      assert.deepEqual(await answers(pool, 'slip_take'), []);

      // Past it with a reason, which stands beside the movement of the goods.
      const { runtime } = w.app;
      const { checks } = (await runtime.entry.run(MANAGER, (view) =>
        runtime.readyBefore.standing(view, {
          operationId: ISSUE,
          recordId: slip,
          company: COMPANY,
          input: {},
        }),
      ))!;
      const [{ key, standing }] = checks as [(typeof checks)[number]];
      assert.ok(standing.state === 'open' && standing.seen);
      const past = [{ key, seen: standing.seen, reason: 'The van leaves now' }];
      const idempotencyKey = randomUUID();
      const taken = await runtime.entry.run(MANAGER, async (view) => {
        const during = <T>(work: () => Promise<T>) =>
          duringPress(
            { view, operationId: ISSUE, input: {}, past, byPerson: true },
            work,
          );
        const reviewed = await during(() =>
          runtime.operationGateway.prepareIssueConfirmation(
            view,
            ISSUE,
            slip,
            COMPANY,
          ),
        );
        return runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: ISSUE,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey,
          },
          runtime.operationMediation.goingPast(
            view,
            runtime.operationMediation.issueInvocation(view, 'UI'),
            past,
          ),
        );
      });
      assert.equal(taken.outcome, 'succeeded', JSON.stringify(taken));
      assert.equal(await w.onHand(), before - 2);
      assert.deepEqual(await answers(pool, 'slip_take'), [
        '1 | The van leaves now',
      ]);

      await done(w.world, one);
      const next = await w.order('RP-2', [
        { description: 'Hose', qty: '1', item: w.item, price: '85' },
      ]);
      const posted = await w.post(await w.review(await slipOf(next.recordId)));
      assert.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
      assert.equal(await w.onHand(), before - 3);
    } finally {
      await w.close();
    }
  });
});

test('a booking is not confirmed while the list is open', async () => {
  await withAgentWorlds('ready-booking', async (worlds) => {
    const base = readApp() as Json;
    const design = waiting(
      bookingRuleBase(base) as Json,
      'custom_visit_equipment_confirm',
    );
    const world = await worlds.fresh('ready-booking', released(design, base));
    const pool = new pg.Pool({ connectionString: world.databaseUrl });
    try {
      const unit = await world.create('custom_equipment', {
        name: 'U-1',
        status: statusValue('ready'),
        zone: 'East',
      });
      const visit = await world.create('custom_visit', { name: 'Order 1' });
      const held = await world.invoke('custom_visit_equipment_hold', {
        recordId: visit.recordId,
        expectedRevision: visit.revision,
        arguments: {
          resourceId: unit.recordId,
          quantity: '1',
          interval: {
            kind: 'time',
            start: '2031-03-04T09:00',
            end: '2031-03-04T12:00',
          },
        },
      });
      const { bookingId } = held.capabilityResult as { bookingId: string };
      const { revision } = await world.read('custom_visit', visit.recordId);
      const confirm = (idempotencyKey: string) =>
        world.invoke(
          'custom_visit_equipment_confirm',
          {
            recordId: visit.recordId,
            expectedRevision: revision,
            arguments: { bookingId, bookingRevision: 1 },
          },
          { idempotencyKey },
        );
      const state = async () =>
        (
          await pool.query<{ state: string }>(
            'SELECT state FROM platform.booking_commitments WHERE booking_id = $1',
            [bookingId],
          )
        ).rows[0]!.state;
      const one = await chore(world);
      const was = await state();
      assert.match(await refusal(confirm(randomUUID())), HELD);
      assert.equal(await state(), was);

      await done(world, one);
      const key = randomUUID();
      assert.equal((await confirm(key)).outcome, 'succeeded');
      assert.notEqual(await state(), was);
      // Done is done: a chore of later does not take the answer back.
      await chore(world);
      assert.equal((await confirm(key)).outcome, 'succeeded');
      assert.deepEqual(await answers(pool, 'equipment_confirm'), ['0']);
    } finally {
      await pool.end();
    }
  });
});

test('a clock does not start while the list is open, and always stops', async () => {
  const base = readApp() as Json;
  const design = waiting(fabricationAuthored() as Json, `${STEP}_clock_in`);
  assert.throws(
    () => waiting(fabricationAuthored() as Json, `${STEP}_clock_out`),
    /a running clock can always be stopped/u,
  );
  assert.throws(
    () =>
      waiting(fabricationAuthored() as Json, `${STEP}_clock_in`, {
        past: 'yes',
      }),
    /cannot be gone past/u,
  );
  const { w } = await clocksWorld('ready-clock', released(design, base));
  const work = await w.world.create(WORK, { name: 'Gate' });
  const step = await w.world.create(
    STEP,
    { name: 'Weld' },
    { work: work.recordId },
  );
  const press = (verb: 'in' | 'out') =>
    w.world.invoke(`${STEP}_clock_${verb}`, {
      recordId: step.recordId,
      ...(verb === 'in' && { arguments: {} }),
    });
  const one = await chore(w.world);
  assert.match(await refusal(press('in')), HELD);
  assert.deepEqual(await w.heads(), []);
  // The button on the page says the same; there is no yes, so no reason either.
  const { runtime } = w.world;
  const server = createSurfaceRuntimeServer(runtime.entry, runtime as never);
  await new Promise<void>((ready) =>
    server.listen(0, '127.0.0.1', () => ready()),
  );
  const baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const { o, page, close } = await clicksOn(baseUrl);
  try {
    const at = new URL('/', baseUrl);
    at.searchParams.set('surface', `${NS}:surface.${STEP}_detail`);
    at.searchParams.set('record', step.recordId);
    at.searchParams.set(GET_SCOPE(STEP), COMPANY);
    await page.goto(at.href);
    await o.press('Clock in as Ana Ruiz');
    await o.press('Review Clock in as Ana Ruiz');
    const text = await o.text();
    assert.match(text, HELD);
    assert.doesNotMatch(text, /Go past it, because/u);
    assert.deepEqual(await w.heads(), []);
  } finally {
    await close();
    await new Promise((ended) => server.close(ended));
  }
  await done(w.world, one);
  assert.equal((await press('in')).outcome, 'succeeded');
  assert.equal((await w.heads()).length > 0, true);
  assert.deepEqual(await answers(w.admin, `${STEP}_clock_in`), ['0']);
});

test('a journal, a recognition run and its undo wait for the list', async () => {
  const local = (operation: string) => operation.split('operation.')[1]!;
  const POST = 'bookkeeping_draft_post';
  const design = applicationFromFixture(
    openItemAuthored({
      posting: true,
      recognition: 'periods',
      extraPatches: [
        ...chores,
        ...[POST, local(RUN), local(REVERSE)].map((press) =>
          readyBefore(press, choreList, TAB),
        ),
      ],
    }),
  );
  await withJobMonths(
    'ready-ledger',
    'invoice',
    async (w) => {
      const owner = await w.company();
      const made = async (type: string, values: Json, relations: Json = {}) => {
        const recordId = randomUUID();
        const { outcome } = await w.world.invoke(`${type}_create`, {
          recordId,
          legalEntityId: owner,
          values: Object.fromEntries(
            Object.entries(values).map(([name, value]) => [
              `${NS}:field.${type}_${name}`,
              value,
            ]),
          ),
          relations,
        } as never);
        assert.equal(outcome, 'succeeded');
        return { recordId };
      };
      const entries = async () =>
        (
          await w.pool.query<{ kind: string }>(
            'SELECT entry_kind AS kind FROM platform.ledger_entries WHERE company_id = $1 ORDER BY entry_number',
            [owner],
          )
        ).rows.map(({ kind }) => kind);
      /** Held while a chore is open and nothing is booked; then it goes. */
      const waits = async (name: string, press: () => Promise<unknown>) => {
        const before = await entries();
        const one = await made(CHORE, { name: 'Sweep' });
        assert.match(await refusal(press()), HELD, name);
        assert.deepEqual(await entries(), before, name);
        assert.deepEqual(await answers(w.pool, name), []);
        await done(w.world as unknown as World, one);
        await press();
        assert.equal((await entries()).length, before.length + 1, name);
        assert.deepEqual(await answers(w.pool, name), ['0']);
      };

      const draft = await made('bookkeeping_draft', {
        kind: `${NS}:option.bookkeeping_draft_kind_manual`,
        currency: 'CAD',
        date: '2025-01-31',
        memo: 'Till',
      });
      for (const [at, [account, side]] of [
        ['4000', 'debit'],
        ['4100', 'credit'],
      ].entries())
        await made(
          'bookkeeping_draft_line',
          {
            number: String(at + 1),
            account_code: account,
            side: `${NS}:option.bookkeeping_draft_line_side_${side!}`,
            amount: '5',
          },
          {
            [`${NS}:relation.bookkeeping_draft_line_draft`]: draft.recordId,
          },
        );
      await w.world.invoke('bookkeeping_draft_ready', {
        ...draft,
        expectedRevision: 1,
      });
      await waits(POST, async () => {
        const { outcome } = await w.world.invoke(POST, {
          ...draft,
          expectedRevision: 2,
        });
        assert.equal(outcome, 'succeeded');
      });

      const paper = await w.document('fee_note', owner, '2025-01-01', [
        { amount: '200', from: '2025-01-01', months: 2 },
      ]);
      await paper.issue('200');
      await waits(local(RUN), () => w.press(RUN, owner));
      await waits(local(REVERSE), () => w.press(REVERSE, owner));
    },
    undefined,
    design,
  );
});
