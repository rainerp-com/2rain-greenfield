// postgres-suite: postgres-652 (estimate 90 s)
/**
 * FACTS-OF-DATES-1 on PostgreSQL: a company rule that asks whether a link of
 * the record is filled in. A hire that comes back with a loader named on it is
 * charged for cleaning; one without is not. The rule is told yes or no, never
 * which loader. Test cases only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openComposedApplicationRuntime } from '../../apps/api/src/composition-root.js';
import { worldOver } from '../agent/agent-world.js';
import {
  chargeStep,
  cleaningRule,
  HIRE,
  HIRE_LOADER,
  RETURNED,
  RETURNED_OP,
} from '../helpers/company-rule-fixture.js';
import {
  customerARelease,
  hirePresses,
} from '../helpers/company-rule-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const f = (local: string) => `northstar.app:field.custom_${local}`;
const rule = cleaningRule({
  steps: [chargeStep()],
  block: {
    label: 'Loader rule',
    inputs: [{ key: 'named', label: 'A loader is named', type: 'boolean' }],
    body: 'return { charge: input.named };',
    examples: [
      { label: 'With', input: { named: true }, output: { charge: true } },
      { label: 'Without', input: { named: false }, output: { charge: false } },
    ],
  },
  use: {
    entityId: HIRE,
    inputs: [{ port: 'named', fieldId: HIRE_LOADER, link: 'filled' }],
    proposes: { transitionId: RETURNED, position: 1, steps: [chargeStep()] },
  },
});

test(
  'a company rule is told whether a link is filled in',
  {
    timeout: 900_000,
  },
  async () => {
    await withEphemeralPostgres(
      'when-then-rule',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const runtime = await openComposedApplicationRuntime({
          compiledApplication: customerARelease([rule]).compiled,
          databaseUrl,
          tenantSlug: 'when-then-rule',
        });
        try {
          const world = worldOver(
            runtime,
            String(c.database),
            databaseUrl,
            'when-then-rule',
          );
          const a = hirePresses(
            runtime as never,
            world,
            pool,
            runtime.identity.tenantId,
          );
          const client = (
            await world.invoke('custom_client_create', {
              recordId: randomUUID(),
              relations: {},
              values: { [f('client_name')]: 'Acme' },
            })
          ).readBack!.recordId;
          const loader = (
            await world.create('custom_loader', { name: 'Loader 7' })
          ).recordId;
          const hire = async (name: string, links: Record<string, string>) =>
            (
              await world.create(
                'custom_hire',
                {
                  name,
                  charge_quantity: '1',
                  cleaning_price: '150',
                  returned_on: '2026-12-23',
                  currency: 'CAD',
                },
                { client, ...links },
              )
            ).recordId;
          for (const [name, links, says, made] of [
            ['With', { loader }, /A loader is named yes\): asks for/u, 1],
            ['Without', {}, /A loader is named no\): nothing to add/u, 0],
          ] as const) {
            const id = await hire(name, links);
            const shown = await a.page('custom_hire', RETURNED_OP, id);
            assert.equal(shown.statusCode, 200, shown.html);
            assert.match(shown.text, says);
            assert.ok((await shown.confirm()).statusCode < 400);
            assert.equal((await a.raised(id)).length, made);
            assert.equal(await a.stage('custom_hire', id), 'returned');
          }
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
