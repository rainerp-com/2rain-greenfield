// postgres-suite: postgres-823 (estimate 170 s)
/**
 * TASKS-RENTAL: what the set-up of the rental company met on its way, cured in
 * batch 281; what is still missing is said as today's. The record is `docs/execution/packets/TASKS-RENTAL.md`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  draftPriceRule,
  staffRoleChoices,
} from '../../packages/customization/src/index.js';
import { ZONE, entity, field, relation } from '../helpers/proof-names.js';
import { withProofWorld } from '../helpers/proof-world.js';
import {
  DESK_ROLE,
  HIRE,
  INVOICE,
  RENTAL_STEPS,
  SLOT,
} from '../helpers/tasks-rental-design.js';
import { composeSteps, normalized } from '../helpers/three-in-one-setup.js';

const named = (...names: string[]) =>
  RENTAL_STEPS.filter((step) => names.includes(step.name));

test('task 28: the price form takes a fee charged once that goes with the rent; what the form of a role offers', () => {
  const { authored } = composeSteps(named('Machines and hires', 'Hire price'));
  const fee = draftPriceRule(authored, {
    record: entity(HIRE),
    name: 'Hire fee',
    unit: 'atStart',
    schedule: 'withTime',
    currency: 'CAD',
    customer: relation(`${HIRE}_customer`),
    currencyField: field(`${HIRE}_currency`),
    start: field(`${HIRE}_starts_at`),
    end: field(`${HIRE}_ends_at`),
    zone: ZONE,
    slot: SLOT,
    early: 'actualEnd',
    invoice: { target: entity(INVOICE) },
  });
  assert.match(JSON.stringify(fee), /"orWith":"firstTimeBill"/u);
  // The form of a role takes the hire desk as Nora fills it in, and offers
  // nothing with which its people make a PDF or
  // send a customer a link (tasks 9 and 31).
  const design = normalized(
    composeSteps([...RENTAL_STEPS, DESK_ROLE]).authored,
  );
  const offered = staffRoleChoices(
    design as never,
    new Set(design.permissions.map((one) => String(one.permissionId))),
  );
  assert.ok(offered.length > 100);
  assert.deepEqual(
    offered.filter(({ permissionId }) =>
      /documents:|contacts:|customer_disclose/u.test(permissionId),
    ),
    [],
  );
});

test(
  'task 18: a job whose link to its hire is required goes live with the hand-over step',
  { timeout: 900_000 },
  () =>
    withProofWorld(
      'tasks-rental-refused',
      named(
        'Machines and hires',
        'Delivery jobs',
        'Delivered hands the machine over',
      ),
      async (w) => {
        const { rows } = await w.pool.query<{ n: number }>(
          'SELECT count(*)::integer AS n FROM platform.booking_commitments',
        );
        assert.equal(
          rows[0]!.n,
          0,
          'the check before go-live booked something',
        );
      },
    ),
);
