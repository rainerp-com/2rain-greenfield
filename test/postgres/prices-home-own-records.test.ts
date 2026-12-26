// postgres-suite: postgres-653 (estimate 140 s)
/**
 * PRICES-HOME-1 with READ-SCOPE-1 on PostgreSQL: the customer's page adds up
 * every job of the customer, so a person who sees only their own jobs reads
 * the limit there and no figure.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { NS } from '../agent/agent-world.js';
import {
  entity,
  field,
  JOB,
  ownJobs,
  relation,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorld } from '../helpers/role-reads-world.js';
import type { Person } from '../helpers/time-clock-world.js';

test(
  'PRICES-HOME-1: who sees only their own jobs reads no figure of the customer',
  { timeout: 600_000 },
  async () => {
    const w = await roleReadsWorld(
      'prices-home-own',
      {
        kind: 'addLink',
        entity: entity(JOB),
        label: 'Customer',
        target: entity('party'),
      },
      {
        kind: 'addField',
        entity: entity(JOB),
        field: {
          label: 'Worth',
          type: 'money',
          currency: { kind: 'fixed', code: 'CAD' },
        },
      },
      {
        kind: 'guardMove',
        entity: entity(JOB),
        action: 'Finish',
        requires: {
          kind: 'creditLimit',
          customer: relation(`${JOB}_customer`),
          limit: field('party_credit_limit'),
          amount: { field: field(`${JOB}_worth`) },
          agreed: ['Done'],
        },
      },
      ownJobs,
    );
    try {
      const customer = randomUUID();
      const party = await w.invokeAs(w.ana, 'party_create', {
        recordId: customer,
        values: {
          [field('party_number')]: 'C-1',
          [field('party_name')]: 'Harbour',
          [field('party_contact_summary')]: 'Terms',
          [field('party_default_currency')]:
            `${NS}:option.party_default_currency_cad`,
          [field('party_credit_limit')]: '500',
        },
      });
      assert.equal(party.outcome, 'succeeded');
      for (const [name, worth, worker] of [
        ['Alpha', '120.5', w.ben.worker],
        ['Beta', '80', w.ana.worker],
      ] as const) {
        const job = await w.made(
          JOB,
          { name, value: '1', worth },
          { customer, ...(worker && { technician: worker }) },
        );
        assert.equal(
          (await w.act(w.ana, JOB, 'action_finish', job)).outcome,
          'succeeded',
        );
      }
      const page = async (who: Person) => {
        const { values } = (
          await w.ask(who, 'party_credit_get', {
            recordId: customer,
            includeArchived: false,
          })
        ).records[0]!;
        return [
          'credit_limit',
          'open_balance',
          'on_order',
          'available_credit',
        ].map((key) => values[`${NS}:metric.customer_${key}`] ?? null);
      };
      assert.deepEqual(await page(w.ana), [
        '500.00',
        '0.00',
        '200.50',
        '299.50',
      ]);
      assert.deepEqual(await page(w.ben), ['500.00', null, null, null]);
    } finally {
      await w.close();
    }
  },
);
