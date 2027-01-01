// postgres-suite: postgres-832 (estimate 190 s)
/**
 * CHANGE-ACT, a waiting yes: when a go-live makes an action ask for something
 * else, or a check of it ends, a request that waits and a yes that nobody used
 * are taken back, and whoever asked reads on the record what changed. A change
 * that leaves the action alone takes nothing back, and a step back is never
 * refused. On a record type that is made up here.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

type Actor = 'buyer' | 'manager';
const KILN = 'custom_kiln';
const kiln = `${NS}:entity.${KILN}`;
const f = (name: string) => `${NS}:field.${KILN}_${name}`;
const FIRE = `${NS}:operation.${KILN}_action_fire`;
const asking = (asks: string[], mustFill?: string[]) => ({
  kind: 'extendLifecycle',
  entity: kiln,
  states: [],
  transitions: [],
  asking: [{ action: 'Fire', asks, ...(mustFill && { mustFill }) }],
});
const text = (label: string) => ({
  kind: 'addField',
  entity: kiln,
  field: { type: 'text', label },
});

test(
  'a request that waits, and a yes nobody used, are taken back where the action asks otherwise',
  { timeout: 1_200_000 },
  () =>
    withEphemeralPostgres(
      'action-asks-waiting',
      async ({ connection, pool }) => {
        const database = String(connection.database);
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
        const options = { databaseUrl, tenantSlug: 'action-asks-waiting' };
        const runtime = await openComposedApplicationRuntime(options);
        const world = worldOver(
          runtime,
          database,
          databaseUrl,
          options.tenantSlug,
        );
        const { service, close } = await openCustomizeService(options);
        const as = <T>(
          actor: Actor,
          act: (
            view: Parameters<Parameters<typeof runtime.entry.run<T>>[1]>[0],
          ) => Promise<T>,
        ) =>
          runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            act,
          );
        const draft = async (change: unknown) => {
          const one = await service.draft(change, 'visualBuilder');
          assert.ok(one.status === 'drafted', JSON.stringify(one));
          return one.patchId;
        };
        const publish = async (change: unknown) => {
          const patchId = await draft(change);
          await service.approve(patchId);
          await service.activate(patchId);
        };
        /** What the page of Customize says a change does to what waits. */
        const saysBefore = async (change: unknown) => {
          const patchId = await draft(change);
          const says = (await service.status()).patches.find(
            (one) => one.patchId === patchId,
          )?.underWay;
          await service.approve(patchId);
          await service.activate(patchId);
          return says;
        };
        const kilnOf = async (name: string) =>
          (await world.create(KILN, { name })).recordId;
        const ask = async (
          recordId: string,
          values: Record<string, string> = {},
        ) => {
          const { revision } = await world.read(KILN, recordId);
          await as('buyer', (view) =>
            runtime.recordApprovals.submit(
              view,
              FIRE,
              {
                recordId,
                expectedRevision: revision,
                ...(Object.keys(values).length && { arguments: values }),
              },
              COMPANY,
            ),
          );
        };
        const sayYes = (recordId: string) =>
          as('manager', async (view) => {
            const waiting = (await runtime.recordApprovals.worklist(view)).find(
              (one) => one.recordId === recordId,
            );
            assert.ok(waiting, 'nothing waits');
            assert.equal(
              await runtime.recordApprovals.decide(
                view,
                waiting.approvalId,
                'APPROVED',
                'Go ahead',
              ),
              'decided',
            );
          });
        const press = async (
          recordId: string,
          values: Record<string, string> = {},
        ) =>
          world
            .invoke(
              `${KILN}_action_fire`,
              {
                recordId,
                expectedRevision: (await world.read(KILN, recordId)).revision,
                ...(Object.keys(values).length && { arguments: values }),
              },
              { actor: 'buyer', recordCompanyId: COMPANY },
            )
            .then(
              ({ outcome }) => String(outcome),
              (error: Error & { code?: string; cause?: Error }) =>
                `${String(error.code)} ${error.message} ${error.cause?.message ?? ''}`,
            );
        const open = async (recordId: string) =>
          (
            await pool.query<{ status: string; open: boolean }>(
              'SELECT status, withdrawn_at IS NULL AS open FROM platform.record_move_approvals WHERE record_id=$1 ORDER BY requested_at',
              [recordId],
            )
          ).rows.map((one) => `${one.status} ${one.open ? 'open' : 'back'}`);
        const page = async (recordId: string, actor: Actor = 'buyer') =>
          (
            await as(actor, (view) =>
              renderSurfaceRuntimeWithData(
                view,
                `/?${new URLSearchParams({
                  surface: `${NS}:surface.${KILN}_detail`,
                  record: recordId,
                  [`${NS}:parameter.${KILN}_get_legal_entity_scope`]: COMPANY,
                }).toString()}`,
                runtime as never,
              ),
            )
          ).html;
        const told = async (recordId: string) =>
          /data-requests-taken-back><h3>Taken back<\/h3><p>(.*?)<\/p>/u.exec(
            await page(recordId),
          )?.[1] ?? null;
        try {
          await publish({
            kind: 'changeSet',
            patches: [
              {
                kind: 'addRecordType',
                label: 'Kiln',
                companyOwnership: 'entityOwned',
                fields: [
                  { label: 'Name', type: 'text', required: true },
                  { label: 'Slip', type: 'text' },
                  { label: 'Glaze', type: 'text' },
                ],
              },
              {
                kind: 'declareLifecycle',
                entity: kiln,
                initial: 'Cold',
                states: [{ label: 'Cold' }, { label: 'Hot' }],
                transitions: [
                  { from: 'Cold', to: 'Hot', label: 'Fire' },
                  { from: 'Hot', to: 'Cold', label: 'Cool' },
                ],
              },
              { kind: 'requireApproval', entity: kiln, action: 'Fire' },
            ],
          });
          const [waits, given, later] = [
            await kilnOf('Waits'),
            await kilnOf('Given'),
            await kilnOf('Later'),
          ];
          await ask(waits);
          await ask(given);
          await sayYes(given);

          // Another box on the record: the action is as it was.
          assert.equal(await saysBefore(text('Shelf')), undefined);
          assert.deepEqual(await open(waits), ['PENDING open']);
          assert.deepEqual(await open(given), ['APPROVED open']);
          assert.equal(await told(waits), null);

          // It asks for one more thing: both are taken back, before anybody can
          // use them, and the page of Customize said how many.
          const says = await saysBefore(asking([f('slip')], [f('slip')]));
          assert.deepEqual(says, [
            '2 requests for a yes to “Fire” wait, or have a yes that nobody used yet, and that asks for something else then. They are taken back when this goes live, never counted as given; whoever asked reads on the record what changed, and asks again.',
          ]);
          assert.deepEqual(await open(waits), ['PENDING back']);
          assert.deepEqual(await open(given), ['APPROVED back']);
          assert.match(
            (await told(waits)) ?? '',
            /^Your request for a yes to “Fire” was taken back on .*Nobody decided on it.* It asks for “Slip” now, and it has to be filled in\. Ask again with “Fire” on this record if you still want it\.$/u,
          );
          assert.match(
            (await told(given)) ?? '',
            /The yes that was given was not used.*“Slip”/u,
          );
          assert.doesNotMatch(
            await page(waits, 'manager'),
            /data-requests-taken-back/u,
          );
          assert.match(
            await press(given, { [f('slip')]: 'S-1' }),
            /APPROVAL/u,
            'the yes of before was counted as given',
          );
          // A direct request must pass the same check as Fire. A supplied
          // blank cannot fall back to the old answer. Omission is different.
          const saved = await world.create(KILN, {
            name: 'Saved',
            slip: 'Written',
          });
          const refused = async (
            recordId: string,
            values: Record<string, string>,
            reason: string,
          ) => {
            const answer = await ask(recordId, values).then(
              () => 'asked',
              (error: Error & { cause?: Error }) =>
                `${error.message} ${error.cause?.message ?? ''}`,
            );
            assert.match(answer, /“Slip” has to be filled in/u, reason);
            assert.deepEqual(await open(recordId), []);
          };
          for (const slip of ['', '   ', '\u200B', '\u2800'])
            await refused(
              saved.recordId,
              { [f('slip')]: slip },
              'a blank request borrowed the saved answer',
            );
          // Same type and ID, different company. No request may use a
          // reason entered on the other record.
          const other = randomUUID();
          const company = await world.invoke('legal_entity_create', {
            recordId: other,
            values: {
              [`${NS}:field.legal_entity_code`]: 'LATER',
              [`${NS}:field.legal_entity_name`]: 'Other company',
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          });
          assert.equal(company.outcome, 'succeeded');
          const same = randomUUID();
          const twin = worldOver(
            runtime,
            database,
            databaseUrl,
            options.tenantSlug,
            other,
          );
          await twin.create(
            KILN,
            { name: 'Elsewhere', slip: 'Other slip' },
            {},
            same,
          );
          await world.create(KILN, { name: 'Here' }, {}, same);
          await refused(
            same,
            {},
            'a request borrowed a slip from another company',
          );
          const own = randomUUID();
          await twin.create(KILN, { name: 'Empty elsewhere' }, {}, own);
          await world.create(
            KILN,
            { name: 'Ours', slip: 'Local answer' },
            {},
            own,
          );
          await ask(own);
          await sayYes(own);
          assert.equal(
            await press(own),
            'succeeded',
            'a blank twin blocked a local answer',
          );
          assert.equal((await twin.read(KILN, own)).revision, 1);
          // Asked again with it, and done.
          await ask(given, { [f('slip')]: 'S-1' });
          await sayYes(given);
          assert.equal(await told(given), null);
          assert.equal(await press(given, { [f('slip')]: 'S-1' }), 'succeeded');
          assert.equal(
            (await world.read(KILN, given)).values[f('slip')],
            'S-1',
          );

          // A check of it comes, and ends: the same.
          await publish({
            kind: 'guardMove',
            entity: kiln,
            action: 'Fire',
            requires: { kind: 'textGiven', field: f('glaze') },
          });
          await ask(later, { [f('slip')]: 'S-2' });
          assert.deepEqual(await open(later), ['PENDING open']);
          // A step back is never refused, and takes back what was asked of the
          // other design; the older request stays taken back.
          assert.equal((await service.rollback()).status, 'rolledBack');
          assert.deepEqual(await open(later), ['PENDING back']);
          assert.deepEqual(await open(waits), ['PENDING back']);
          assert.match(
            (await told(later)) ?? '',
            /Something that was checked before it is not checked any more\./u,
          );
          // And it asks for it no more.
          await ask(later, { [f('slip')]: 'S-2' });
          await publish(asking([]));
          assert.deepEqual(await open(later), ['PENDING back', 'PENDING back']);
          assert.match((await told(later)) ?? '', /asks for “Slip” no more\./u);
        } finally {
          await close();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
