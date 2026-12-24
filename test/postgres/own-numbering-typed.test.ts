// postgres-suite: postgres-314 (estimate 200 s)
/**
 * NUMBER-OWN-1 on PostgreSQL, the other half: a number people typed until now
 * goes on by itself, a first number that is taken is refused in words, a type
 * every company shares has one series, somebody typing at the moment of the
 * switch cannot take a number twice, and a rollback takes nothing from anybody.
 *
 * Agreements and zones are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  AGREEMENTS,
  NUMBERED,
  NUMBER_SETUP,
  ZONES,
} from '../helpers/own-numbering-fixture.js';
import { field, N, withProofWorld } from '../helpers/proof-world.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const NUMBER = field(`${AGREEMENTS}_agreement_number`);

test('a typed number goes on by itself', { timeout: 900_000 }, (t) =>
  withProofWorld('own-numbering-typed', NUMBER_SETUP, async (w) => {
    const agreement = (number: string) =>
      w.create(AGREEMENTS, { agreement_number: number });
    const read = async (id: string) =>
      (await w.world.read(AGREEMENTS, id)).values[NUMBER];
    const draft = (member: Record<string, unknown>) =>
      w.service.draft(member as unknown as CustomizationPatch, 'visualBuilder');
    /** The test's clock is no table of a release: away while one goes live. */
    const goLive = async (patchId: string) => {
      const { rows } = await w.pool.query<{ instant: Date }>(
        'DELETE FROM public.booking_test_clock RETURNING instant',
      );
      await w.pool.query('DROP TABLE public.booking_test_clock');
      const live = await w.service.activate(patchId as never);
      await w.pool.query(
        'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
      );
      await w.pool.query('INSERT INTO public.booking_test_clock VALUES ($1)', [
        rows[0]!.instant,
      ]);
      return live;
    };
    const zone = async (name: string) => {
      const recordId = randomUUID();
      await w.press(`${ZONES}_create`, {
        recordId,
        values: { [field(`${ZONES}_name`)]: name },
        relations: {},
      });
      return recordId;
    };
    const old = [
      await agreement('A-0149'),
      await agreement('Smith 7'),
      await agreement('Smith 7'),
      await agreement('a-0150'),
    ];
    const cancelled = await agreement('B-20260001');
    await w.press(
      `${AGREEMENTS}_archive`,
      await w.onRecord(AGREEMENTS, cancelled),
    );

    await t.test(
      'a first number that is taken already is refused, and the refusal says which to take',
      async () => {
        const low = await draft({
          ...NUMBERED.agreements.draft(),
          start: '0101',
        });
        assert.equal(low.status, 'refused');
        assert.match(
          (low as { message: string }).message,
          /A-0150 is already in “Agreement number” \(archived records count too\), so the numbers cannot start at A-0101\. Start at 0151 or higher, choose other letters, or correct that number first if it is a mistake\./u,
        );
        // Far off, on an archived record.
        const far = await draft({
          ...NUMBERED.agreements.draft(),
          prefix: 'B',
          start: '0001',
        });
        assert.match(
          (far as { message: string }).message,
          /B-20260001 is already in “Agreement number”.*Start at 20260002 or higher/u,
        );
      },
    );

    await t.test(
      'who types at the moment of the switch cannot take a number the series then gives',
      async () => {
        const change = await draft(NUMBERED.agreements.draft());
        assert.ok(change.status === 'drafted', JSON.stringify(change));
        await w.service.approve(change.patchId);
        const typed = {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: { [NUMBER]: 'A-0151' },
          relations: {},
        };
        const { rows } = await w.pool.query<{ name: string }>(
          `SELECT DISTINCT table_name AS name FROM information_schema.columns
            WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`,
        );
        let companies = '';
        for (const { name } of rows)
          if (
            (
              await w.pool.query(
                `SELECT 1 FROM north_star_module."${name}" WHERE record_id = $1`,
                [COMPANY],
              )
            ).rowCount
          )
            companies ||= name;
        holder.release();
        assert.notEqual(lateAnswer, 'succeeded');
        assert.equal(await read(typed.recordId), 'A-0151');
        const next = await w.create(AGREEMENTS, { place: 'Yard' });
        assert.equal(await read(next), 'A-0152');
      },
    );

    await t.test(
      'typed numbers stay as they are; new ones differ from every one',
      async () => {
        assert.deepEqual(await Promise.all(old.map(read)), [
          'A-0149',
          'Smith 7',
          'Smith 7',
          'a-0150',
        ]);
        const made = await Promise.all(
          ['Shop', 'Site', 'Dock'].map((place) =>
            w.create(AGREEMENTS, { place }),
          ),
        );
        assert.deepEqual((await Promise.all(made.map(read))).sort(), [
          'A-0153',
          'A-0154',
          'A-0155',
        ]);
      },
    );

    await t.test(
      'a type every company shares has one series, and a rollback keeps every number',
      async () => {
        const north = await zone('North');
        const change = await draft(NUMBERED.zones.draft());
        assert.ok(change.status === 'drafted', JSON.stringify(change));
        await w.service.approve(change.patchId);
        assert.equal((await goLive(change.patchId)).status, 'activated');
        const zoneNumber = async (id: string) =>
          (await w.world.read(ZONES, id)).values[
            field(`${ZONES}_zone_number`)
          ] ?? null;
        const east = await zone('East');
        assert.equal(await zoneNumber(north), null);
        assert.equal(await zoneNumber(east), 'Z-1');
        assert.equal(await zoneNumber(await zone('South')), 'Z-2');
        // Back to the release before: nobody loses a number, work goes on.
        await w.service.rollback();
        const west = await zone('West');
        await w.edit(ZONES, west, { name: 'Far west' });
        assert.equal((await w.world.read(ZONES, west)).revision, 2);
        const again = await w.create(AGREEMENTS, { place: 'Quay' });
        assert.equal(await read(again), 'A-0156');
        // The change once more: the numbers are still there, and it says so.
        const back = await draft(NUMBERED.zones.draft());
        assert.match(
          (back as { message?: string }).message ?? '',
          /Z-2 is already in “Zone number”.*Start at 3 or higher/u,
        );
      },
    );
  }),
);
