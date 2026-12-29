// postgres-suite: postgres-699 (estimate 120 s)
/**
 * PICK-LIST-1 on PostgreSQL: booked units on the list of the day. None is ever
 * left out without a word: one whose place is not filled in, one of a kind
 * with two links to a place and one the reader may not see stand on every
 * shop's list, under "No place known". A hire firm's trailers and cranes.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import pg from 'pg';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { toTakeSaid } from '../../packages/postgres-provider/src/to-take-source.js';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  pickSheetRead,
  type PickSheet,
} from '../../packages/postgres-provider/src/pick-sheet-read.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SemanticQueryPolicyDeniedError,
  type SemanticQueryRequestEnvelope,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, withAgentWorlds } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  managerIsOwner,
  ofPlace,
  openDailyStock,
} from '../helpers/daily-stock-world.js';
import { ent, fld, rel } from '../helpers/line-stock-fixture.js';
import { MANAGER, NS } from '../helpers/line-stock-world.js';

type Values = Record<string, ImmutableJsonValue>;
const MONDAY = '2031-03-03';
const LOCATION = `${NS}entity.location`;

function hireRelease() {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const type = (label: string, fields: unknown[] = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
  });
  const link = (entity: string, label: string) => ({
    kind: 'addLink',
    entity: ent(entity),
    label,
    target: LOCATION,
  });
  const patches = [
    type('Trailer'),
    link('trailer', 'Kept at'),
    type('Crane'),
    link('crane', 'Home'),
    link('crane', 'Now at'),
    type('Hire', [{ label: 'Goes out on', type: 'date' }]),
  ] as unknown as CustomizationPatch[];
  const applied = () => {
    const result = applyCustomizationPatches(base, patches, undefined, true);
    assert.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
  };
  for (const [unit, label] of [
    ['trailer', 'Trailer'],
    ['crane', 'Crane'],
  ] as const) {
    const now = applied() as never;
    const resource = draftBookableResource(bookableResourceTargets(now), {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: ent(unit) },
    });
    patches.push(
      resource,
      draftBookingSlot(
        bookableResourceTargets(now),
        bookingOwnerTargets(now),
        {
          kind: 'declareBookingSlot',
          bookingSlot: {
            action: 'declare',
            ownerEntityId: ent('hire'),
            resourceEntityId: ent(unit),
            role: unit,
            roleLabel: label,
          },
        },
        [resource],
      ),
    );
  }
  const authored = applied() as Record<string, unknown>;
  authored.package = base.package;
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored as never,
    customPermissionBindings(authored as never),
  );
}

test('PICK-LIST-1 booked units', { timeout: 600_000 }, async (t) => {
  await withAgentWorlds('pick-sheet-booked', async (worlds) => {
    const world = await worlds.fresh('hires', hireRelease());
    const pool = new pg.Pool({ connectionString: world.databaseUrl });
    const login = new URL(world.databaseUrl);
    login.username = 'north_star_runtime';
    const runtimePool = new pg.Pool({ connectionString: login.toString() });
    try {
      const { runtime } = world;
      const scope = {
        tenantId: runtime.identity.tenantId,
        environmentId: runtime.identity.environmentId,
      };
      const done = (result: { outcome: string }) =>
        assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
      const create = async (
        type: string,
        values: Values,
        relations: Record<string, string> = {},
      ) => {
        const recordId = randomUUID();
        done(
          await world.invoke(`custom_${type}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values: Object.fromEntries(
              Object.entries(values).map(([name, value]) => [
                fld(`${type}_${name}`),
                value,
              ]),
            ),
            relations: Object.fromEntries(
              Object.entries(relations).map(([name, id]) => [
                rel(`${type}_${name}`),
                id,
              ]),
            ),
          }),
        );
        return recordId;
      };
      const seeded = composedApplicationSeed('distributor').find(
        (r) => r.operationId === `${NS}operation.location_create`,
      )!;
      const shop = async (name: string) => {
        const recordId = randomUUID();
        done(
          await world.invoke('location_create', {
            recordId,
            values: {
              ...(seeded.values as Values),
              [`${NS}field.location_code`]: name,
              [`${NS}field.location_name`]: name,
            },
            relations: {},
          }),
        );
        return recordId;
      };
      const [north, south] = [await shop('North'), await shop('South')];
      let days = 0;
      const hire = async (
        name: string,
        unit: 'trailer' | 'crane',
        resourceId: string,
        goes: string | null = MONDAY,
      ) => {
        const recordId = await create('hire', {
          name,
          ...(goes && { goes_out_on: goes }),
        });
        const start = new Date(Date.UTC(2031, 2, 3 + days++))
          .toISOString()
          .slice(0, 10);
        done(
          await world.invoke(`custom_hire_${unit}_hold`, {
            recordId,
            expectedRevision: 1,
            arguments: {
              resourceId,
              quantity: '1',
              interval: {
                kind: 'time',
                start: `${start}T08:00`,
                end: `${start}T17:00`,
              },
            },
          } as Values),
        );
      };
      await openDailyStock(pool, scope, ['pickList']);
      await managerIsOwner({ app: { runtime } } as never, pool, scope);
      const as = <T>(work: (view: never) => Promise<T>) =>
        runtime.entry.run(MANAGER, (view) => work(view as never));
      const { dailyStock } = runtime;
      assert.equal(
        await as((view) =>
          dailyStock.setPart(view, {
            company: COMPANY,
            part: 'pickList',
            itemId: null,
            on: true,
          }),
        ),
        null,
      );
      const choose = (unitPlaces: Record<string, string>) =>
        as((view) =>
          dailyStock.sheet.setSource(
            view,
            COMPANY,
            {
              entityId: ent('hire'),
              stages: [],
              dayField: fld('hire_goes_out_on'),
              unitPlaces,
            },
            true,
          ),
        );
      assert.equal(await choose({}), null);
      const read = async (
        place: string | null,
        sheets: ReturnType<typeof pickSheetRead> = dailyStock.sheet,
      ) => {
        const sheet = await as((view) =>
          sheets.sheet(view, COMPANY, {
            from: MONDAY,
            to: MONDAY,
            undated: false,
          }),
        );
        assert.ok(!('withheld' in sheet), JSON.stringify(sheet));
        return ofPlace(sheet as PickSheet, place);
      };
      /** [place, what, for, why its place is not known] */
      const units = (sheet: PickSheet) =>
        sheet.groups.flatMap((group) =>
          group.units.map((unit) => [
            group.place,
            unit.what,
            unit.record.name,
            unit.noPlace ?? null,
          ]),
        );
      const empty = await create('trailer', { name: 'Trailer 1' });
      const kept = await create(
        'trailer',
        { name: 'Trailer 2' },
        { kept_at: north },
      );
      await hire('Hire 9', 'trailer', empty);
      await hire('Hire 10', 'trailer', kept);

      await t.test(
        'one without a place stands on every shop’s list, with its name and its hire',
        async () => {
          const lost = [null, 'Trailer 1', 'Hire 9', 'empty'];
          assert.deepEqual(units(await read(south)), [lost]);
          assert.doesNotMatch(
            toTakeSaid(await read(south)).join(' '),
            /Nothing is to be taken/u,
          );
          assert.deepEqual(units(await read(north)), [
            ['North', 'Trailer 2', 'Hire 10', null],
            lost,
          ]);
          assert.deepEqual(units(await read(null)), units(await read(north)));
        },
      );

      await t.test(
        'a kind with two links to a place waits for the owner’s choice, and says so',
        async () => {
          const crane = await create(
            'crane',
            { name: 'Crane 1' },
            { home: north, now_at: south },
          );
          await hire('Hire 11', 'crane', crane);
          const waits = [null, 'Crane 1', 'Hire 11', 'links'];
          for (const place of [north, south, null])
            assert.ok(
              units(await read(place)).some(
                (unit) => JSON.stringify(unit) === JSON.stringify(waits),
              ),
            );
          const offer = (
            await as((view) => dailyStock.sheet.offers(view, COMPANY))
          ).find(({ entityId }) => entityId === ent('hire'))!;
          assert.deepEqual(
            offer.units
              .map(({ links }) => links.map(({ label }) => label))
              .sort((a, b) => a.length - b.length),
            [['Kept at'], ['Home', 'Now at']],
          );
          assert.match(
            (await choose({ [ent('crane')]: rel('trailer_kept_at') })) ?? '',
            /do not have that link/u,
          );
          assert.equal(
            await choose({ [ent('crane')]: rel('crane_now_at') }),
            null,
          );
          assert.deepEqual(units(await read(south))[0], [
            'South',
            'Crane 1',
            'Hire 11',
            null,
          ]);
          assert.equal(
            units(await read(north)).some(([, what]) => what === 'Crane 1'),
            false,
          );
          assert.equal(await choose({ [ent('crane')]: 'off' }), null);
          assert.equal(
            units(await read(null)).some(([, what]) => what === 'Crane 1'),
            false,
          );
        },
      );

      await t.test(
        'more hires of one day than one question reads: all are on it',
        async () => {
          for (let n = 0; n < 70; n++)
            await hire(`Day hire ${String(n)}`, 'trailer', kept);
          const sheet = await read(north);
          assert.equal(
            units(sheet).filter(([, what]) => what === 'Trailer 2').length,
            71,
          );
          assert.deepEqual(sheet.unitsUnread, []);
        },
      );

      const HIDDEN = 'Chosen, you may not see which';
      await t.test(
        'one the reader may not open: chosen, and no name, number or place of it',
        async () => {
          const { queryGateway } = runtime;
          const denies = (queryId: string) =>
            queryId.startsWith(`${NS}query.custom_trailer_`);
          const sheets = pickSheetRead(runtimePool, {
            invoke: (
              ...asked: [
                Parameters<typeof queryGateway.invoke>[0],
                SemanticQueryRequestEnvelope,
              ]
            ) =>
              denies(asked[1].queryId)
                ? Promise.reject(
                    new SemanticQueryPolicyDeniedError(
                      asked[1].queryId,
                      asked[0],
                    ),
                  )
                : queryGateway.invoke(...asked),
            previewEligibility:
              queryGateway.previewEligibility.bind(queryGateway),
            previewOwnRecordsOnly:
              queryGateway.previewOwnRecordsOnly.bind(queryGateway),
            previewWithheldFields:
              queryGateway.previewWithheldFields.bind(queryGateway),
          } as never);
          const seen = units(await read(south, sheets)).filter(
            ([, , record]) => record === 'Hire 9' || record === 'Hire 10',
          );
          assert.deepEqual(seen.sort(), [
            [null, HIDDEN, 'Hire 10', 'hidden'],
            [null, HIDDEN, 'Hire 9', 'hidden'],
          ]);
        },
      );
      await t.test(
        'without the right to the kind at all, the same, never “not chosen yet”',
        async () => {
          await pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
              WHERE resource_id=$1 AND revoked_at IS NULL`,
            [ent('trailer')],
          );
          const sheet = await read(south);
          assert.deepEqual(
            units(sheet).filter(([, , record]) => record === 'Hire 10'),
            [[null, HIDDEN, 'Hire 10', 'hidden']],
          );
          assert.doesNotMatch(JSON.stringify(sheet), /Trailer|not chosen/u);
        },
      );
    } finally {
      await runtimePool.end();
      await pool.end();
      await world.close();
    }
  });
});
