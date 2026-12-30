// postgres-suite: postgres-444 (estimate 296 s)
/**
 * PAIRS-FIX-1: parts that refused one another before, on one order. Lines took
 * stock before there were stages, edits of an agreed order need an approval,
 * bill lines choose their account and deliveries count each line; then the
 * order is billed, booked, charged, clocked and logged. The figures are what
 * each does alone, to the cent and the piece, and all of it is taken back.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { JOB, ORDER } from '../helpers/part-pairs-company.js';
import {
  plus,
  releaseOf,
  worldOn,
  type Case,
  type Figures,
} from '../helpers/part-pairs-world.js';
import { headers, timeWorld } from '../helpers/time-clock-world.js';

const LINES = `${ORDER}_lines`;
const DELIVERY = 'custom_deliveries';
/** In the order an owner adds them: each was refused after one before it. */
const PARTS = [
  'cost.order',
  'stock.cost',
  'calc.amount',
  'calc.total',
  'stage.plain',
  'approval.edits',
  'books.lineAccount',
  'raise.bill',
  'price.once',
  'booking.tracked',
  'booking.stock',
  'count.delivered',
  'time.order',
  'time.log',
] as const;
const said = (error: unknown) => {
  const one = error as { code?: string; cause?: unknown; message?: string };
  return `${one.code ?? ''} ${one.message ?? ''} ${String((one.cause as Error | undefined)?.message ?? '')}`;
};
const outcome = (work: Promise<unknown>) => work.then(() => 'done', said);

test('one order counted, booked, billed, charged, clocked and logged', async (t) => {
  const { authored, release } = releaseOf(PARTS);
  const time = await timeWorld('pairs-fix', release);
  const w = await worldOn(authored, time);
  const { world, admin } = w;
  const at = [time.tenant, time.environment, COMPANY];
  // The bill lines are posted to other income, not to the default account.
  await admin.query(
    `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
     VALUES ($1,$2,$3,$4,'4900','northstar.ledger:role.other_income',true,'4900') ON CONFLICT DO NOTHING`,
    [...at, randomUUID()],
  );
  const action = (id: string) => w.actions.find((one) => one.id === id)!;
  const onOther = (amount: number): Figures => ({
    receivable: amount,
    other_income: -amount,
    'open on bills': amount,
  });
  /** The line of two pieces. */
  const firstLine = async (on: Case) => {
    const { rows } = await admin.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${w.table(LINES)} AS line WHERE to_jsonb(line)::text LIKE '%' || $1 || '%'`,
      [on.order],
    );
    for (const { id } of rows) {
      const { values } = await world.read(LINES, id);
      if (Number(values[`${NS}:field.${LINES}_quantity`]) === 2) return id;
    }
    throw new Error('no line of two');
  };
  const revision = async (local: string, id: string) =>
    (await world.read(local, id)).revision;
  const deliver = async (on: Case, line: string, quantity: string) => {
    const { recordId } = await world.create(
      DELIVERY,
      { name: `D-${randomUUID().slice(0, 6)}` },
      { order: on.order },
    );
    await world.create(
      `${DELIVERY}_lines`,
      { line_number: '1', delivered: quantity, unit: 'EA' },
      { parent: recordId, ordered: line },
    );
    return recordId;
  };
  const move = async (local: string, verb: string, recordId: string) =>
    world.invoke(`${local}_action_${verb}`, {
      recordId,
      expectedRevision: await revision(local, recordId),
    });
  const logged = async (on: Case, key: string) =>
    world.invoke(
      `${ORDER}_log_add`,
      {
        recordId: on.order,
        arguments: { body: 'Loaded' },
      },
      { idempotencyKey: key },
    );

  await t.test(
    'all of it on one order adds up, and is taken back',
    async () => {
      const on = await w.start();
      const first = await firstLine(on);
      const before = await w.figures(on);
      const delivery = await deliver(on, first, '2');
      await move(DELIVERY, 'confirm', delivery);
      assert.deepEqual(await w.figures(on), before, 'a count moves no figure');

      await action('take').press(on);
      let sum = plus(before, action('take').adds);
      assert.deepEqual(await w.figures(on), sum);
      await move(ORDER, 'agree', on.order);
      sum = plus(sum, { 'orders agreed': 1 });
      await action('handOver').press(on);
      sum = plus(sum, action('handOver').adds);
      assert.deepEqual(await w.figures(on), sum);
      await action('bill').press(on);
      sum = plus(sum, onOther(21.53));
      assert.deepEqual(
        await w.figures(on),
        sum,
        'the lines are billed to the cent, on the account that was chosen',
      );
      await action('fee').press(on);
      sum = plus(sum, onOther(25));
      assert.deepEqual(await w.figures(on), sum);

      // The clock and the log write rows of their own.
      const key = randomUUID();
      assert.equal((await logged(on, key)).outcome, 'succeeded');
      assert.equal((await logged(on, key)).outcome, 'succeeded');
      const clock = await time.clockIn(time.ana, ORDER, on.order);
      await time.clockOut(
        time.ana,
        ORDER,
        on.order,
        String(clock.entryId),
        Number(clock.entryRevision ?? 1),
      );
      assert.deepEqual(await w.figures(on), sum);
      const { rows } = await admin.query<{ n: string }>(
        'SELECT count(*)::text AS n FROM platform.work_log_entries WHERE record_id=$1',
        [on.order],
      );
      assert.equal(rows[0]!.n, '1', 'the same press twice is one entry');

      // Agreed: an edit needs its approval, and the buttons do not take it over.
      assert.notEqual(
        await outcome(
          world.invoke(`${ORDER}_update`, {
            recordId: on.order,
            expectedRevision: await revision(ORDER, on.order),
            patch: { [`${NS}:field.${ORDER}_note`]: 'later' },
          }),
        ),
        'done',
        'an agreed order was edited without its approval',
      );

      await action('fee').undo(on);
      await action('bill').undo(on);
      await action('handOver').undo(on);
      await action('take').undo(on);
      await move(ORDER, 'reopen', on.order);
      await move(DELIVERY, 'take_back', delivery);
      assert.deepEqual(await w.figures(on), before, 'something is left behind');
    },
  );

  await t.test(
    'the same bill pressed twice, by two at once, is one bill',
    async () => {
      const on = await w.start();
      const before = await w.figures(on);
      const { entry, operationGateway, operationMediation } = world.runtime;
      const expectedRevision = await revision(ORDER, on.order);
      const press = () =>
        entry.run(headers('manager'), (view) => {
          const operationId = `${NS}:operation.${ORDER}_bills_generate`;
          const input = { recordId: on.order, expectedRevision };
          return operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              idempotencyKey: randomUUID(),
              confirmationGrant: operationMediation.issueConfirmationGrant(
                view,
                operationId,
                input,
              ),
            },
            operationMediation.issueInvocation(view, 'UI'),
          );
        });
      const answers = await Promise.all([outcome(press()), outcome(press())]);
      assert.ok(answers.includes('done'), answers.join(' | '));
      await assert.rejects(action('bill').press(on), /Nothing new to bill/u);
      await w.issueDraft(on.customer);
      assert.deepEqual(
        await w.figures(on),
        plus(before, onOther(21.53)),
        'two presses are one bill, on the account that was chosen',
      );
    },
  );

  await t.test(
    'the ordered quantity still never goes below what was delivered',
    async () => {
      const on = await w.start();
      const first = await firstLine(on);
      // Everything that stands beside the count is on the order as well.
      await action('handOver').press(on);
      await action('bill').press(on);
      const held = await w.figures(on);
      const two = [
        await deliver(on, first, '2'),
        await deliver(on, first, '1'),
      ];
      const answers = await Promise.all(
        two.map((id) => outcome(move(DELIVERY, 'confirm', id))),
      );
      assert.equal(
        answers.filter((one) => one === 'done').length,
        1,
        answers.join(' | '),
      );
      assert.match(
        answers.find((one) => one !== 'done')!,
        /PROGRESS_QUANTITY_EXCEEDED/u,
      );
      // Whichever came first, the rest of the two may still come, and no more.
      const counted = answers[0] === 'done' ? 2 : 1;
      const change = async (line: string, quantity: string) =>
        outcome(
          world.invoke(`${LINES}_update`, {
            recordId: line,
            expectedRevision: await revision(LINES, line),
            patch: { [`${NS}:field.${LINES}_quantity`]: quantity },
          }),
        );
      // This line is on an issued bill, which answers first and names it.
      assert.match(
        await change(first, counted === 2 ? '1' : '0.5'),
        /DOCGEN_LINE_INVOICED .*it is on issued bills? /u,
      );
      assert.deepEqual(await w.figures(on), held);

      // A line that is delivered and not billed: only the count refuses.
      const unbilled = await w.start();
      const line = await firstLine(unbilled);
      await move(DELIVERY, 'confirm', await deliver(unbilled, line, '1'));
      assert.match(await change(line, '0.5'), /PROGRESS/u);
      assert.equal(await change(line, '1'), 'done');
    },
  );

  await t.test(
    'another company counts, bills and books nothing of this order',
    async () => {
      const on = await w.start();
      const first = await firstLine(on);
      const theirs = randomUUID();
      const made = await outcome(
        world.invoke(`${DELIVERY}_create`, {
          recordId: theirs,
          legalEntityId: time.companyB,
          values: { [`${NS}:field.${DELIVERY}_name`]: 'Theirs' },
          relations: { [`${NS}:relation.${DELIVERY}_order`]: on.order },
        }),
      );
      assert.notEqual(made, 'done', 'a delivery of another company took it');
      const own = await deliver(on, first, '1');
      const { rows } = await admin.query<{ company: string }>(
        `SELECT DISTINCT legal_entity_id::text AS company FROM ${w.table(DELIVERY)} WHERE record_id=$1`,
        [own],
      );
      assert.deepEqual(rows, [{ company: COMPANY }]);
    },
  );

  const size = await admin.query<{ size: string }>(
    'SELECT pg_database_size(current_database())::text AS size',
  );
  t.diagnostic(`database bytes at the end: ${size.rows[0]!.size}`);
  assert.ok(JOB);
});
