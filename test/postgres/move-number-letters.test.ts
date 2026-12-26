// postgres-suite: postgres-599 (estimate 200 s)
/**
 * SMALL-GAPS-275 on PostgreSQL (review of e0a5cf328): the numbers an action
 * gives know every one that was ever given. The letters change, a record is
 * agreed in between and its number is written over; then the letters go back,
 * by a new change or by the release before. The number that no record shows any
 * more is on somebody's paper, and nobody else gets it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  APPROVAL_NUMBER,
  CONTRACT_NUMBER,
  finishVisit,
  HIRE,
  JOB,
  moveId,
  STEP,
  TYPES,
  VISIT,
} from '../helpers/move-number-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { entity, field, N, relation } from '../helpers/proof-names.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const CONTRACT = field(`${HIRE}_contract_number`);
const APPROVAL = field(`${JOB}_approval_number`);

test('letters that change and go back', { timeout: 900_000 }, (t) =>
  withEphemeralPostgres(
    'move-number-letters',
    async ({ connection: c }) => {
      const made = composeSteps([
        TYPES,
        STEP,
        CONTRACT_NUMBER,
        APPROVAL_NUMBER,
      ]);
      const options = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'move-number-letters',
        compiledApplication: installableRelease(
          made.changes.map(({ patch }) => patch),
        ),
      };
      const app = await startComposedApplication({ ...options, port: 0 });
      const { service, close } = await openCustomizeService(options);
      try {
        const over = (company: string) => {
          const world = worldOver(
            app.runtime,
            String(c.database),
            '',
            options.tenantSlug,
            company,
          );
          const press = async (operation: string, input: unknown) => {
            const done = await world.invoke(operation, input as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          };
          return {
            create: async (type: string, links = {}, more = {}) => {
              const recordId = randomUUID();
              await press(`${type}_create`, {
                recordId,
                ...(type !== 'legal_entity' && { legalEntityId: company }),
                values: { [field(`${type}_name`)]: 'Test', ...more },
                relations: links,
              });
              return recordId;
            },
            press: async (
              type: string,
              recordId: string,
              action: string,
              more = {},
            ) =>
              press(`${type}_${action}`, {
                recordId,
                expectedRevision: (await world.read(type, recordId)).revision,
                ...more,
              }),
            read: async (type: string, id: string, of: string) =>
              (await world.read(type, id)).values[of] ?? null,
          };
        };
        const w = over(COMPANY);
        const agreed = async (on = w) => {
          const id = await on.create(HIRE);
          await on.press(HIRE, id, 'action_agree');
          return id;
        };
        const contract = (id: string, on = w) => on.read(HIRE, id, CONTRACT);
        const approval = (id: string) => w.read(JOB, id, APPROVAL);
        const numbered = (
          type: string,
          numberField: string,
          prefix: string,
          start: string,
          ...actions: string[]
        ) => ({
          kind: 'declareNumbering',
          entity: entity(type),
          numberField,
          prefix,
          start,
          onMoves: actions.map((label) => moveId(made.authored, type, label)),
        });
        const draft = (...patches: Record<string, unknown>[]) =>
          service.draft(
            (patches.length === 1
              ? patches[0]
              : {
                  kind: 'changeSet',
                  patches,
                }) as unknown as CustomizationPatch,
            'visualBuilder',
          );
        const publish = async (...patches: Record<string, unknown>[]) => {
          const change = await draft(...patches);
          assert.ok(change.status === 'drafted', JSON.stringify(change));
          await service.approve(change.patchId);
          const { status } = await service.activate(change.patchId);
          assert.equal(status, 'activated');
        };

        const [first, second] = [await agreed(), await agreed()];
        assert.deepEqual(
          [await contract(first), await contract(second)],
          ['C-1', 'C-2'],
        );
        const job = await w.create(JOB);
        await w.press(JOB, job, 'action_approve');
        assert.equal(await approval(job), 'A-0101');

        await publish(
          numbered(HIRE, CONTRACT, 'D', '1', 'Agree'),
          numbered(JOB, APPROVAL, 'E', '1', 'Approve', 'Approve by phone'),
        );
        await w.press(HIRE, second, 'action_back_to_quote');
        await w.press(HIRE, second, 'action_agree');
        assert.equal(await contract(second), 'D-1');
        // The other one is written over by the action of a visit.
        await w.press(JOB, job, 'action_take_back');
        const visit = await w.create(VISIT, {
          [relation(`${VISIT}_job`)]: job,
        });
        await finishVisit(app.runtime, COMPANY, visit);
        assert.equal(await approval(job), 'E-1');

        await t.test(
          'a change back is told which number comes next',
          async () => {
            const low = await draft(
              numbered(HIRE, CONTRACT, 'C', '2', 'Agree'),
            );
            assert.match(
              (low as { message?: string }).message ?? low.status,
              /C-2 was given in “Contract number” before, and no number is given a second time, so the numbers cannot start at C-2\. Start at 3 or higher, or choose other letters\./u,
            );
            const right = await draft(
              numbered(HIRE, CONTRACT, 'C', '3', 'Agree'),
            );
            assert.equal(right.status, 'drafted', JSON.stringify(right));
          },
        );

        await t.test(
          'the release before goes on after the highest',
          async () => {
            await service.rollback();
            assert.equal(await contract(await agreed()), 'C-3');
            // The one that gave its number away gets a new one as well.
            await w.press(HIRE, second, 'action_back_to_quote');
            await w.press(HIRE, second, 'action_agree');
            assert.equal(await contract(second), 'C-4');
            const next = await w.create(JOB);
            await w.press(JOB, next, 'action_approve');
            assert.equal(await approval(next), 'A-0102');
          },
        );

        await t.test('another company counts its own only', async () => {
          const other = over(
            await w.create(
              'legal_entity',
              {},
              {
                [field('legal_entity_code')]: 'SF',
                [field('legal_entity_is_default')]: false,
                [field('legal_entity_status')]:
                  `${N}option.legal_entity_status_active`,
              },
            ),
          );
          assert.equal(await contract(await agreed(other), other), 'C-1');
        });

        await t.test(
          'a mistake somebody typed is no given number',
          async () => {
            await publish({
              kind: 'declareNumbering',
              entity: entity(HIRE),
              remove: 'yes',
            });
            const id = await w.create(HIRE);
            for (const typed of ['C-900', 'D-900', 'none'])
              await w.press(HIRE, id, 'update', {
                patch: { [CONTRACT]: typed },
              });
            const again = await draft(
              numbered(HIRE, CONTRACT, 'C', '5', 'Agree'),
            );
            assert.equal(again.status, 'drafted', JSON.stringify(again));
          },
        );
      } finally {
        await close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
