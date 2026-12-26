// postgres-suite: postgres-731 (estimate 60 s)
/**
 * CANCELLED-ASKS-1: what is due again. A plan last done on 31 January 2024 and
 * due every month is overdue. Dropped, it is due for nothing; taken up again,
 * it is overdue as before.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { DUE, dueChain, dueRelease } from '../helpers/due-fixture.js';
import { withDueWorld } from '../helpers/due-world.js';

test(
  'CANCELLED-ASKS-1: a dropped record is due for nothing',
  { timeout: 600_000 },
  async () => {
    await withDueWorld(
      'cancelled-asks-due',
      async (w) => {
        const values = { months: '1', last_done: '2024-01-31' };
        const machine = await w.add('machine', { name: 'M' });
        const links = { machine: machine.recordId };
        const plan = await w.add('plan', { name: 'Mine', ...values }, links);
        await w.add('plan', { name: 'Beside it', ...values }, links);
        const second = await w.secondCompany();
        const theirs = await w.add(
          'machine',
          { name: 'T' },
          {},
          { company: second },
        );
        await w.add(
          'plan',
          { name: 'Theirs', ...values },
          { machine: theirs.recordId },
          { company: second },
        );
        const due = async (company = w.company) => {
          const { rows, counts } = await w.list({ company });
          return [
            rows
              .filter(({ status }) => status === 'overdue')
              .map(({ title }) => title)
              .sort(),
            counts.overdue,
          ];
        };
        const own = async () =>
          (await w.list({ record: { entityId: DUE.plan, id: plan.recordId } }))
            .rows.length;
        assert.deepEqual(await due(), [['Beside it', 'Mine'], 2]);
        const dropped = await w.press('custom_plan_action_drop', plan);
        assert.deepEqual(
          await due(),
          [['Beside it'], 1],
          'a dropped record is still due',
        );
        assert.equal(await own(), 0);
        assert.deepEqual(await due(second), [['Theirs'], 1]);
        await w.press('custom_plan_action_take_up_again', dropped);
        assert.deepEqual(await due(), [['Beside it', 'Mine'], 2]);
        assert.equal(await own(), 1);
      },
      dueRelease([
        ...dueChain(),
        {
          kind: 'declareLifecycle',
          entity: DUE.plan,
          initial: 'Open',
          states: [{ label: 'Open' }, { label: 'Dropped' }],
          transitions: [
            { label: 'Drop', from: 'Open', to: 'Dropped', cancels: true },
            { label: 'Take up again', from: 'Dropped', to: 'Open' },
          ],
        },
      ]),
    );
  },
);
