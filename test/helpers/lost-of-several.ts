/**
 * LOST-UNIT-2, step 3, on PostgreSQL: one of several units of an order is lost.
 * 90.00 a day; a pump costs 9,400.00 to replace. Its days and its price end, the
 * others go on, and one bill says all that is due by then.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';

import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { LOSS, REPORT, UNDO, VISIT } from './lost-of-several-steps.js';
import { pressFollowed } from './press-followed.js';
import { at as wall } from './lost-unit-world.js';
import {
  at,
  field,
  relation,
  type Json,
  type ProofWorld,
} from './proof-world.js';
import {
  INVOICE,
  ORDER,
  PUMP,
  RULE,
  UNIT,
  severalUnits,
} from './several-units.js';

/** The worlds whose price is published. */
const priced = new WeakSet<ProofWorld>();
const as = (actor: string) => ({
  headers: { cookie: `northstar-demo-actor=${actor}` },
});

export async function lostOfSeveral(
  w: ProofWorld,
  /** Another set of pumps beside the first, in the same books. */
  code = '',
  /** So many pieces of their product are at the depot. */
  stocked = '20',
  /** In place of the price a day of a unit: the prices of the order itself. */
  prices?: (order: string) => Promise<void>,
) {
  const s = await severalUnits(
    w,
    stocked,
    new Date(Date.now() - 6 * 86_400_000).toISOString(),
    code,
  );
  const alder = await w.party('Alder');
  const { entry, operationGateway, operationMediation } = w.world.runtime;
  const review = (
    operationId: string,
    recordId: string,
    given?: Record<string, ImmutableJsonValue>,
    actor = 'manager',
  ) =>
    entry.run(as(actor), (view) =>
      operationGateway.prepareMoveReview(
        view,
        operationMediation.issueInvocation(view, 'UI'),
        operationId,
        recordId,
        COMPANY,
        given,
      ),
    );
  type Reviewed = Awaited<ReturnType<typeof review>>;
  /** What follows the unit is read with it, and the yes is to that too. */
  const follows = (
    operationId: string,
    reviewed: Reviewed,
    actor = 'manager',
  ) =>
    entry.run(as(actor), async (view) =>
      operationGateway.previewFollows(
        view,
        requestOf(operationId, reviewed),
        operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  const requestOf = (operationId: string, reviewed: Reviewed) => ({
    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
    operationId,
    input: reviewed.input ?? null,
    idempotencyKey: randomUUID(),
    confirmationGrant: reviewed.grant ?? null,
  });
  const confirm = async (
    operationId: string,
    reviewed: Reviewed,
    actor = 'manager',
  ) => {
    const read = await follows(operationId, reviewed, actor);
    return entry.run(as(actor), (view) =>
      operationGateway.invoke(
        view,
        requestOf(operationId, reviewed),
        operationMediation.issueInvocation(
          view,
          'UI',
          undefined,
          undefined,
          read?.digest,
        ),
      ),
    );
  };
  const said = ({ review: told }: Reviewed): string =>
    [
      ...(told.actionLines ?? []).flatMap((line) => [
        ...(line.notes ?? []),
        line.figures?.summary ?? '',
        ...(line.figures?.rows.map((row) => row.join(' | ')) ?? []),
        line.outcome === 'run'
          ? ''
          : `${line.operationId} ${line.outcome}: ${plainRefusalSentence(line.refusal) ?? String((line.refusal as Error | undefined)?.stack)}`,
      ]),
      String((told.stopped as Error | undefined)?.stack ?? ''),
    ]
      .filter(Boolean)
      .join('\n');
  const lostOn = (day: string) => ({ [field(`${UNIT}_lost_on`)]: day });
  let named = 0;
  /** An order with a line for each of these, agreed, out since its start. */
  const out = async (
    start: string,
    ends: readonly string[],
    /** The day for which a visit is planned, where there is one. */
    stops?: string,
    /** By place in the order: a price a day agreed for that line alone. */
    own: Readonly<Record<number, string>> = {},
    /** By place in the order: a unit of another product, kept elsewhere. */
    stocks: Readonly<
      Record<number, { item: string; depot: string; out: string }>
    > = {},
    /** What the order itself says beside its name and currency. */
    more: Json = {},
  ) => {
    await w.clock(start);
    const one = await s.order(alder, `Order ${String((named += 1))}`, more);
    const lines = [];
    for (const end of ends) lines.push(await one.unit(start, end));
    if (!priced.has(w)) {
      priced.add(w);
      if (prices) await prices(one.id);
      else
        await w.publish(UNIT, lines[0]!.line, RULE, {
          day: '90',
          week: '630',
          fourWeek: '2520',
        });
    }
    if (stops !== undefined)
      for (const unit of lines)
        await w.edit(UNIT, unit.line, { stops_on: stops });
    for (const [k, day] of Object.entries(own))
      await w.publish(
        UNIT,
        lines[Number(k)]!.line,
        RULE,
        { day, week: '2520', fourWeek: '9000' },
        { own: true },
      );
    await one.move('agree');
    const units = [];
    for (const [k, unit] of lines.entries()) {
      const name = `L-${String(named)}${String(k + 1)}`;
      const pump = await w.create(
        PUMP,
        { name, replacement_price: '9400' },
        {
          stock_item: (stocks[k] ?? s).item,
          kept_at: (stocks[k] ?? s).depot,
          out_at: (stocks[k] ?? s).out,
        },
      );
      if (stops === undefined) await unit.move('agree');
      else
        await pressFollowed(
          w.world.runtime,
          `northstar.app:operation.${UNIT}_action_agree`,
          (await w.onRecord(UNIT, unit.line)) as never,
        );
      await unit.hold(pump);
      await unit.confirm();
      // Stock is recorded at the real time, for the time it happened.
      await w.clock(Date.now());
      await unit.out(new Date(at(start)).toISOString());
      await w.clock(start);
      units.push({ ...unit, pump, name });
    }
    return { ...one, units };
  };
  const cents = async (line: string) =>
    (await w.charges(line, INVOICE)).map((c) => c.cents);
  /** The invoices of an order that stand, with what their lines come to. */
  const bills = async () => {
    const found = [];
    for (const row of await w.world.list(
      `northstar.app:query.${INVOICE}_list`,
    )) {
      const lines = await w.linesOf(INVOICE, row.recordId);
      found.push({
        id: row.recordId,
        state: await w.state(INVOICE, row.recordId),
        lines: lines
          .map(({ values }) => Number(values[field(`${INVOICE}_lines_amount`)]))
          .sort((x, y) => x - y),
        text: JSON.stringify(lines.map(({ values }) => values)),
      });
    }
    return found;
  };
  const report = async (line: string, day: string) => {
    const reviewed = await review(REPORT, line, lostOn(day));
    assert.ok(reviewed.grant, said(reviewed));
    const done = await confirm(REPORT, reviewed);
    assert.equal(done.outcome, 'succeeded');
    return said(reviewed);
  };
  const undo = async (line: string) => {
    const reviewed = await review(UNDO, line);
    assert.ok(reviewed.grant, said(reviewed));
    const done = await confirm(UNDO, reviewed);
    assert.equal(done.outcome, 'succeeded');
    return said(reviewed);
  };
  const losses = async (order: string) =>
    (
      await w.world.list(`northstar.app:query.${LOSS}_list`, {
        parentScope: {
          recordId: order,
          relationId: relation(`${LOSS}_parent`),
        },
      })
    ).length;
  /** The visits planned since `known` for the unit of that name. */
  const visits = async (unit: string, known: ReadonlySet<string>) =>
    Promise.all(
      (await w.world.list(`northstar.app:query.${VISIT}_list`))
        .filter(
          ({ recordId, values }) =>
            !known.has(recordId) && values[field(`${VISIT}_name`)] === unit,
        )
        .map(async ({ recordId, values }) => ({
          id: recordId,
          day: String(values[field(`${VISIT}_day`)]),
          state: await w.state(VISIT, recordId),
        })),
    );
  return {
    ...s,
    outAt: s.out,
    customer: alder,
    review,
    follows,
    visits,
    confirm,
    said,
    lostOn,
    out,
    cents,
    bills,
    report,
    undo,
    losses,
  };
}

export async function lostOfSeveralCases(
  t: TestContext,
  w: ProofWorld,
  code = '',
): Promise<void> {
  /** Stock is recorded at the real time, so all of it happened these days, and
   * each case has a stock item of its own. */
  const day = (days: number) => wall(days).slice(0, 10);
  const start = wall(-5);
  const now = () => w.clock(Date.now());
  const instant = (days: number) => new Date(at(wall(days))).toISOString();
  const fresh = async (own: string) => {
    const s = await lostOfSeveral(w, `${code}${own}`);
    const known = await s.bills();
    return {
      ...s,
      since: async () =>
        (await s.bills()).filter(
          ({ id }) => !known.some((one) => one.id === id),
        ),
    };
  };

  await t.test(
    'one of three is lost: its days and its price end, one bill, the others go on',
    async () => {
      const s = await fresh('');
      const o = await s.out(start, [wall(5), wall(5), wall(5)]);
      const [a, b, c] = o.units;
      assert.equal(await s.pieces(), '17/3');
      // C comes back after two days and is not billed yet.
      await now();
      await c!.back(instant(-3));
      const told = await s.report(a!.line, day(-3));
      // To the end of that day: three days. C: two.
      assert.deepEqual(await s.cents(a!.line), ['27000'], told);
      assert.deepEqual(await s.cents(c!.line), ['18000'], told);
      assert.deepEqual(await s.cents(b!.line), [], told);
      const [bill, ...more] = await s.since();
      assert.equal(more.length, 0);
      assert.deepEqual(bill!.lines, [180, 270, 9400]);
      assert.equal(bill!.state, 'open');
      assert.match(bill!.text, new RegExp(a!.name, 'u'));
      assert.equal(await w.state(UNIT, a!.line), 'lost');
      assert.equal(await w.state(UNIT, b!.line), 'agreed');
      assert.equal(await w.state(ORDER, o.id), 'agreed');
      assert.equal(await w.state(PUMP, a!.pump), 'lost');
      assert.equal(await s.losses(o.id), 1);
      // One came back, one is gone, one is still out.
      assert.equal(await s.pieces(), '18/1');
      // B goes on, comes back after four days, and is billed alone.
      await now();
      await b!.back(instant(-1));
      assert.equal(await w.generate(ORDER, o.id), 'succeeded');
      assert.deepEqual(await s.cents(b!.line), ['36000']);
      assert.deepEqual(await s.cents(a!.line), ['27000']);
    },
  );

  await t.test(
    'the undo: it is out again with its price, its bill is void, and the others are billed again once',
    async () => {
      const s = await fresh('-U');
      const o = await s.out(start, [wall(5), wall(5)]);
      const [a, b] = o.units;
      await now();
      await b!.back(instant(-3));
      await s.report(a!.line, day(-4));
      const [bill] = await s.since();
      assert.deepEqual(bill!.lines, [180, 180, 9400]);
      assert.equal(await s.pieces(), '19/0');
      await s.undo(a!.line);
      assert.equal(await w.state(INVOICE, bill!.id), 'void');
      assert.equal(await w.state(UNIT, a!.line), 'agreed');
      assert.equal(await w.state(PUMP, a!.pump), 'available');
      assert.equal(await s.losses(o.id), 0);
      assert.equal(await s.pieces(), '19/1');
      a!.written(2);
      // A comes back now after all: every day since, each begun one whole.
      const days = Math.ceil((Date.now() - at(start)) / 86_400_000);
      await now();
      await a!.back();
      assert.equal(await w.generate(ORDER, o.id), 'succeeded');
      const standing = (await s.since()).filter(
        ({ state }) => state !== 'void',
      );
      assert.deepEqual(
        standing.map(({ lines }) => lines),
        [[180, days * 90]],
      );
    },
  );

  await t.test(
    'two units of one order are lost, one after the other, and the first is taken back alone',
    async () => {
      const s = await fresh('-T');
      const o = await s.out(start, [wall(5), wall(5)]);
      const [a, b] = o.units;
      await now();
      await s.report(a!.line, day(-4));
      await s.report(b!.line, day(-3));
      assert.deepEqual(
        (await s.since())
          .map(({ lines }) => lines)
          .sort((x, y) => x[0]! - y[0]!),
        [
          [180, 9400],
          [270, 9400],
        ],
      );
      await s.undo(a!.line);
      assert.equal(await w.state(UNIT, a!.line), 'agreed');
      assert.equal(await w.state(UNIT, b!.line), 'lost');
      assert.equal(await s.losses(o.id), 1);
      assert.deepEqual(
        (await s.since())
          .filter(({ state }) => state !== 'void')
          .map(({ lines }) => lines),
        [[270, 9400]],
      );
      assert.equal(await s.pieces(), '18/1');
    },
  );

  await t.test(
    'a unit exchanged on its line and then lost: the one that is out now is lost, and the undo brings that one back',
    async () => {
      const s = await fresh('-X');
      const o = await s.out(start, [wall(5), wall(5)]);
      const [a] = o.units;
      const other = await w.create(
        PUMP,
        { name: 'L-X9', replacement_price: '8800' },
        { stock_item: s.item, kept_at: s.depot, out_at: s.outAt },
      );
      await now();
      await a!.exchange(other);
      assert.equal(await s.pieces(), '18/2');
      const days = Math.ceil((Date.now() - at(start)) / 86_400_000);
      const told = await s.report(a!.line, day(0));
      const [bill] = await s.since();
      // The line's days run on over the exchange; the price is the second pump's.
      assert.deepEqual(bill!.lines, [days * 90, 8800], told);
      assert.match(bill!.text, /L-X9/u);
      assert.equal(await w.state(PUMP, other), 'lost');
      assert.equal(await w.state(PUMP, a!.pump), 'available');
      assert.equal(await s.pieces(), '18/1');
      await s.undo(a!.line);
      assert.equal(await w.state(INVOICE, bill!.id), 'void');
      assert.equal(await w.state(PUMP, other), 'available');
      assert.equal(await w.state(UNIT, a!.line), 'agreed');
      assert.equal(await s.pieces(), '18/2');
    },
  );

  await t.test(
    'a line with a price of its own is billed at it to the day of the loss, the others at the list',
    async () => {
      const s = await fresh('-P');
      const o = await s.out(start, [wall(5), wall(5)], undefined, { 0: '120' });
      const [a, b] = o.units;
      await now();
      await b!.back(instant(-3));
      const told = await s.report(a!.line, day(-3));
      const [bill] = await s.since();
      // Three days at 120.00, two at 90.00.
      assert.deepEqual(await s.cents(a!.line), ['36000'], told);
      assert.deepEqual(bill!.lines, [180, 360, 9400], told);
      await s.undo(a!.line);
      assert.deepEqual(await s.cents(a!.line), []);
    },
  );

  await t.test(
    'a unit booked in a set: the report says before the yes that it cannot be taken back, and the undo says why',
    async () => {
      const s = await fresh('-S');
      const o = await s.out(start, [wall(5), wall(5)]);
      const [a, b] = o.units;
      await now();
      // FIXTURE: as a set books it; this design has none.
      await w.pool.query(
        `DO $$ BEGIN SET LOCAL session_replication_role=replica;
           UPDATE platform.booking_commitments f SET group_id=gen_random_uuid(),group_kind='kit'
             FROM platform.booking_owner_cursors c
            WHERE c.owner_key=f.owner_key AND c.record_id='${a!.line}'; END $$`,
      );
      const other = await s.review(REPORT, b!.line, s.lostOn(day(-3)));
      assert.doesNotMatch(s.said(other), /one of a set/u);
      assert.match(
        await s.report(a!.line, day(-3)),
        /booked as one of a set\. Once it is reported lost, that cannot be taken back/u,
      );
      const undone = await s.review(UNDO, a!.line);
      assert.match(
        s.said(undone),
        /booked as one of a set, so the report cannot be taken back/u,
      );
      assert.equal(await w.state(UNIT, a!.line), 'lost');
    },
  );

  await t.test(
    'what was planned for the lost unit is named before the yes and called off with it; the others keep theirs, and the undo takes it up again',
    async () => {
      const s = await fresh('-F');
      const earlier = new Set(
        (await w.world.list(`northstar.app:query.${VISIT}_list`)).map(
          ({ recordId }) => recordId,
        ),
      );
      const o = await s.out(start, [wall(5), wall(5)], day(5));
      const [a, b] = o.units;
      const planned = { day: day(5), state: 'planned' };
      const of = async (unit: string) =>
        (await s.visits(unit, earlier)).map(({ day, state }) => ({
          day,
          state,
        }));
      assert.deepEqual(await of('Unit 1'), [planned]);
      await now();
      const reviewed = await s.review(REPORT, a!.line, s.lostOn(day(-3)));
      assert.ok(reviewed.grant, s.said(reviewed));
      const read = await s.follows(REPORT, reviewed);
      assert.match(read?.sentences.join(' ') ?? '', /called off/iu);
      await s.confirm(REPORT, reviewed);
      assert.deepEqual(await of('Unit 1'), [
        { day: day(5), state: 'not_needed' },
      ]);
      assert.deepEqual(await of('Unit 2'), [planned]);
      const undone = await s.review(UNDO, a!.line);
      assert.ok(undone.grant, s.said(undone));
      const again = await s.follows(UNDO, undone);
      assert.match(again?.sentences.join(' ') ?? '', /taken up again/iu);
      await s.confirm(UNDO, undone);
      assert.deepEqual(await of('Unit 1'), [planned]);
      // One that is under way is left alone, and named.
      const [visit] = await s.visits('Unit 2', earlier);
      await w.move(VISIT, visit!.id, 'start');
      const other = await s.review(REPORT, b!.line, s.lostOn(day(-3)));
      assert.ok(other.grant, s.said(other));
      const done = await s.confirm(REPORT, other);
      assert.equal(done.outcome, 'succeeded');
      assert.match(
        JSON.stringify(done.capabilityResult),
        /is started already, so it stays as it is/u,
      );
      assert.equal((await s.visits('Unit 2', earlier))[0]!.state, 'under_way');
    },
  );

  await t.test(
    'two people report two units of one order at the same moment, beside a Generate: nobody is ended, each is billed once',
    async () => {
      const s = await fresh('-R');
      const o = await s.out(start, [wall(5), wall(5)]);
      const [a, b] = o.units;
      const before = await deadlocks(w);
      await now();
      const press = async (line: string, actor: string) => {
        for (let turn = 0; ; turn += 1) {
          const reviewed = await s.review(
            REPORT,
            line,
            s.lostOn(day(-4)),
            actor,
          );
          // On a slow machine a page can wait longer than it may for the other
          // one: it says "try again", and it is asked again.
          if (
            turn < 3 &&
            !reviewed.grant &&
            (reviewed.review.actionLines ?? []).some(
              (line) => line.outcome === 'tryAgain',
            )
          )
            continue;
          assert.ok(reviewed.grant, s.said(reviewed));
          try {
            return (await s.confirm(REPORT, reviewed, actor)).outcome;
          } catch (error) {
            // Whoever was second reads it again, with what the first one billed.
            if (turn > 2) throw error;
          }
        }
      };
      assert.deepEqual(
        await Promise.all([
          press(a!.line, 'manager'),
          press(b!.line, 'buyer'),
          w.generate(ORDER, o.id),
        ]).then((all) => all.slice(0, 2)),
        ['succeeded', 'succeeded'],
      );
      assert.equal(await deadlocks(w), before);
      assert.deepEqual(await s.cents(a!.line), ['18000']);
      assert.deepEqual(await s.cents(b!.line), ['18000']);
      assert.deepEqual(
        (await s.since()).flatMap(({ lines }) => lines).sort((x, y) => x - y),
        [180, 180, 9400, 9400],
      );
    },
  );
}

/** How many PostgreSQL ended because two waited for each other. */
export const deadlocks = async (w: ProofWorld) =>
  Number(
    (
      await w.pool.query<{ n: string }>(
        'SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname=current_database()',
      )
    ).rows[0]!.n,
  );
