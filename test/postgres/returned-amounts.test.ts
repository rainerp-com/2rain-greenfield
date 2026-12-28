// postgres-suite: postgres-521 (estimate 330 s)
/**
 * EXT-FIELDS-1 (review round 1, B2) on PostgreSQL, through the Customize
 * service: an amount typed in CAD under a field that is rolled back never
 * comes back as USD, neither for a new change nor for one drafted before the
 * field was live. In CAD it comes back as it was typed. So does a text field
 * on a built-in type, after another change went live in between.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { NS, worldOver } from '../agent/agent-world.js';
import { OWN_RATE, OWN_RATE_FIELD } from '../helpers/customer-rate-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const rate = (code: string) => ({
  ...OWN_RATE_FIELD,
  field: { ...OWN_RATE_FIELD.field, currency: { kind: 'fixed', code } },
});
const REFUSED =
  '"Own hourly rate" held amounts in CAD before it was taken away, and they would come back as amounts in USD. Choose another name.';

test('a rate typed in CAD never comes back in USD', async () => {
  await withEphemeralPostgres(
    'returned-amounts',
    async ({ connection, pool }) => {
      const database = String(connection.database);
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
      const options = { databaseUrl, tenantSlug: 'returned-amounts' };
      const runtime = await openComposedApplicationRuntime(options);
      const world = worldOver(
        runtime,
        database,
        databaseUrl,
        options.tenantSlug,
      );
      const { service, close } = await openCustomizeService(options);
      try {
        const drafted = async (code: string) => {
          const draft = await service.draft(rate(code), 'visualBuilder');
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          return draft.patchId;
        };
        const publish = async (patchId: string) => {
          await service.approve(patchId);
          const live = await service.activate(patchId);
          assert.equal(live.status, 'activated', JSON.stringify(live));
        };
        const customer = randomUUID();
        const held = async () =>
          (await world.read('party', customer)).values[OWN_RATE];

        const early = await drafted('USD');
        const cad = await drafted('CAD');
        await publish(cad);
        const made = await world.invoke('party_create', {
          recordId: customer,
          values: {
            [`${NS}:field.party_number`]: 'C-85',
            [`${NS}:field.party_name`]: 'Account A',
            [OWN_RATE]: '85',
          },
          relations: {},
        } as never);
        assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        assert.equal(Number(await held()), 85);
        await service.rollback();
        assert.equal(await held(), undefined);

        // Drafted before the field was live: refused where it is approved.
        await assert.rejects(
          service.approve(early),
          (error: Error) => {
            assert.equal(error.message, REFUSED);
            return true;
          },
          'a change drafted earlier brings the CAD amounts back in USD',
        );
        const again = await service.draft(rate('USD'), 'visualBuilder');
        assert.equal(
          again.status === 'refused' ? again.message : again.status,
          REFUSED,
          'the CAD amounts come back in USD',
        );
        // Another name is a new field; the same currency is the same field.
        const other = await service.draft(
          {
            ...rate('USD'),
            field: { ...rate('USD').field, label: 'Own rate (US)' },
          },
          'visualBuilder',
        );
        assert.equal(other.status, 'drafted', JSON.stringify(other));
        // Drafted again it is the change saved first; its review says what
        // comes back (ROLLBACK-DRIFT-2).
        const same = await drafted('CAD');
        assert.equal(same, cad);
        assert.match(
          (await service.reviewChange(same)).renderedDiff,
          /comes back, because this was here and was taken away: “Own hourly rate” on Party\.$/u,
        );
        await publish(same);
        assert.equal(Number(await held()), 85);

        // ROLLBACK-DRIFT-2: a text field on a built-in type is in its search
        // key. Taken back, it stops no later change, and returns as typed.
        const text = async (label: string) => {
          const draft = await service.draft(
            {
              kind: 'addField',
              entity: `${NS}:entity.party`,
              field: { label, type: 'text' },
            },
            'visualBuilder',
          );
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          await publish(draft.patchId);
        };
        const gate = `${NS}:field.custom_party_gate_code`;
        await text('Gate code');
        const second = randomUUID();
        const typed = await world.invoke('party_create', {
          recordId: second,
          values: {
            [`${NS}:field.party_number`]: 'C-86',
            [`${NS}:field.party_name`]: 'Account B',
            [gate]: 'Blue 7',
          },
          relations: {},
        } as never);
        assert.equal(typed.outcome, 'succeeded', JSON.stringify(typed));
        await service.rollback();
        await text('Door note');
        await text('Gate code');
        assert.equal(
          (await world.read('party', second)).values[gate],
          'Blue 7',
        );
        const { rows } = await pool.query<{ mb: number }>(
          'SELECT (pg_database_size(current_database())/1048576)::int mb',
        );
        console.log(`# database size ${String(rows[0]!.mb)} MB`);
      } finally {
        await close();
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
