// postgres-suite: postgres-595 (estimate 200 s)
/**
 * SMALL-GAPS-275 on PostgreSQL (REPAIR S5 and S7, HIRE S43): two links of one
 * record lead to the same customer, asked at every save or only at a move, and
 * the customer behind a link is still active when the work is agreed. In a
 * workshop and in a hire firm.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/index.js';
import {
  CONTRACT,
  CONTRACT_THEIRS,
  ESTIMATE,
  HIRE,
  JOB,
  MACHINE,
  MAKE_JOB,
  RENTAL,
  STILL_THERE,
  THEIRS,
  WORKSHOP,
} from '../helpers/links-agree-fixture.js';
import { entity, field, N, relation } from '../helpers/proof-names.js';
import { said, withRepairWorld } from '../helpers/proof2-repair-world.js';

const NOT_SAVED =
  /The Customer of the linked Machine is not the Customer of this record\. Nothing was saved\. Choose the two that belong together\./u;

test(
  'two links agree, and the linked record is there',
  { timeout: 900_000 },
  (t) =>
    withRepairWorld(
      'links-agree',
      [WORKSHOP, MAKE_JOB, HIRE, THEIRS, CONTRACT_THEIRS, ...STILL_THERE],
      async (w) => {
        const agree = async (type: string, id: string) =>
          w.tried(`${type}_action_agree`, await w.onRecord(type, id));
        const role = (party: string, kind: string) =>
          w.create(
            'party_role',
            { kind: `${N}option.${kind}`, status: `${N}option.active` },
            { party },
          );
        const count = async (type: string) => (await w.all(type)).length;
        const [birch, oak] = [await w.party('Birch'), await w.party('Oak')];
        for (const one of [birch, oak]) await role(one, 'customer');
        const mower = await w.create(
          MACHINE,
          { name: 'Mower' },
          { customer: birch },
        );
        const ours = await w.create(MACHINE, { name: 'Our loader' });

        await t.test('a job names the customer of its machine', async () => {
          const job = (links: Record<string, string>) =>
            w.create(JOB, { name: 'Service' }, links);
          assert.match(
            await said(job({ customer: oak, machine: mower })),
            NOT_SAVED,
          );
          assert.equal(await count(JOB), 0);
          const id = await job({ customer: birch, machine: mower });
          assert.equal(await agree(JOB, id), 'succeeded');
        });

        await t.test(
          'work for ourselves, and a job without a machine',
          async () => {
            for (const links of [
              { machine: ours },
              { machine: mower },
              { customer: oak },
            ] as Record<string, string>[]) {
              const id = await w.create(JOB, { name: 'Free of it' }, links);
              assert.equal(await agree(JOB, id), 'succeeded');
            }
            // A machine that is nobody's is not the customer's machine.
            assert.match(
              await said(
                w.create(
                  JOB,
                  { name: 'Not theirs' },
                  { customer: oak, machine: ours },
                ),
              ),
              NOT_SAVED,
            );
          },
        );

        await t.test(
          'the button of another record is refused too',
          async () => {
            const before = await count(JOB);
            const make = async (customer: string) => {
              const id = await w.create(
                ESTIMATE,
                { name: 'Estimate' },
                { customer, machine: mower },
              );
              const button = (
                w.authored.documentGenerations as {
                  label: string;
                  operationId: string;
                }[]
              ).find(({ label }) => label === 'Make job')!;
              return w.tried(
                button.operationId.split(':operation.')[1]!,
                await w.onRecord(ESTIMATE, id),
              );
            };
            assert.match(await make(oak), NOT_SAVED);
            assert.equal(await count(JOB), before);
            assert.equal(await make(birch), 'succeeded');
            assert.equal(await count(JOB), before + 1);
          },
        );

        await t.test('a hire firm asks only when it agrees', async () => {
          const contract = await w.create(
            CONTRACT,
            { name: 'C-17' },
            { customer: birch },
          );
          const rental = await w.create(
            RENTAL,
            { name: 'Pump' },
            { customer: oak, contract },
          );
          assert.match(
            await agree(RENTAL, rental),
            /Agree is not possible now\. Contract C-17 names Birch as Customer, and this record names Oak as Customer\. Nothing was changed\./u,
          );
          assert.equal(await w.state(RENTAL, rental), 'quote');
          const right = await w.create(
            RENTAL,
            { name: 'Pump' },
            { customer: birch, contract },
          );
          assert.equal(await agree(RENTAL, right), 'succeeded');
        });

        await t.test(
          'a contract that was archived, and brought back',
          async () => {
            const contract = await w.create(
              CONTRACT,
              { name: 'C-18' },
              { customer: birch },
            );
            const rental = await w.create(
              RENTAL,
              { name: 'Saw' },
              { customer: birch, contract },
            );
            const { revision } = await w.world.read(CONTRACT, contract);
            assert.equal(await w.archive(CONTRACT, contract), 'succeeded');
            assert.match(
              await agree(RENTAL, rental),
              /Agree is not possible now\. Contract C-18 is no longer active: it was archived or merged into another one\. Nothing was changed\./u,
            );
            assert.equal(await w.state(RENTAL, rental), 'quote');
            assert.equal(
              await w.restore(CONTRACT, contract, revision + 1),
              'succeeded',
            );
            assert.equal(await agree(RENTAL, rental), 'succeeded');
          },
        );

        await t.test('a customer whose role is no longer active', async () => {
          const dale = await w.party('Dale');
          const job = await w.create(JOB, { name: 'Pump' }, { customer: dale });
          const NONE =
            /Customer Dale has no Party role where Party role is Customer and Role status is Active\./u;
          assert.match(await agree(JOB, job), NONE);
          // A supplier who is active is no active customer.
          await role(dale, 'supplier');
          assert.match(await agree(JOB, job), NONE);
          const customer = await role(dale, 'customer');
          assert.equal(await agree(JOB, job), 'succeeded');
          await w.move(JOB, job, 'back_to_draft');
          await w.press('party_role_update', {
            ...(await w.onRecord('party_role', customer)),
            patch: { [field('party_role_status')]: `${N}option.inactive` },
          });
          assert.match(await agree(JOB, job), NONE);
          assert.equal(await w.state(JOB, job), 'draft');
        });

        await t.test('a role that ends at the same moment', async () => {
          const elm = await w.party('Elm');
          const customer = await role(elm, 'customer');
          const job = await w.create(JOB, { name: 'Pump' }, { customer: elm });
          const other = await w.pool.connect();
          try {
            await other.query('BEGIN');
            await other.query(
              `UPDATE north_star_module.${physicalNameFor('table', entity('party_role'))}
                  SET ${physicalNameFor('column', field('party_role_status'))} = $1
                WHERE record_id = $2`,
              [`${N}option.inactive`, customer],
            );
            let over = false;
            const answer = agree(JOB, job).finally(() => {
              over = true;
            });
            const waits = async () =>
              (
                await w.pool.query(
                  `SELECT 1 FROM pg_stat_activity
                    WHERE wait_event_type = 'Lock' AND query LIKE '%FOR SHARE%'`,
                )
              ).rows.length > 0;
            while (!over && !(await waits()))
              await new Promise((resolve) => setTimeout(resolve, 25));
            await other.query('COMMIT');
            assert.match(await answer, /Customer Elm has no Party role where/u);
          } finally {
            other.release(true);
          }
          assert.equal(await w.state(JOB, job), 'draft');
        });

        await t.test('customers that are merged are one customer', async () => {
          const twice = await w.party('Birch twice');
          const mine = await w.create(
            MACHINE,
            { name: 'Old mower' },
            { customer: twice },
          );
          const job = () =>
            w.create(
              JOB,
              { name: 'Repair' },
              { customer: birch, machine: mine },
            );
          assert.match(await said(job()), NOT_SAVED);
          const pair = {
            entityId: entity('party'),
            duplicateId: twice,
            keepId: birch,
          };
          const at = <T>(run: (view: never) => Promise<T>) =>
            w.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              run as never,
            ) as Promise<T>;
          // While something open names the duplicate, they are not merged.
          const early = await at((view) =>
            w.app.runtime.recordMerges.preview(view, pair),
          );
          assert.ok(early.kind === 'preview' && early.confirmation === null);
          assert.deepEqual(
            early.blockers.flatMap(({ shown }) => shown.map((x) => x.recordId)),
            [mine],
          );
          await w.move(MACHINE, mine, 'scrap');
          const seen = await at((view) =>
            w.app.runtime.recordMerges.preview(view, pair),
          );
          assert.ok(seen.kind === 'preview' && seen.confirmation);
          const done = await at((view) =>
            w.app.runtime.recordMerges.confirm(view, {
              ...pair,
              ...seen.confirmation!,
              requestKey: randomUUID(),
            }),
          );
          assert.equal(done.kind, 'merged', JSON.stringify(done));
          // The finished machine keeps the name that was merged away.
          assert.equal(await agree(JOB, await job()), 'succeeded');
        });

        await t.test('a machine sold after its job was written', async () => {
          const id = await w.create(
            JOB,
            { name: 'Before the sale' },
            { customer: birch, machine: mower },
          );
          await w.pool.query(
            `UPDATE north_star_module.${physicalNameFor('table', entity(MACHINE))}
                SET ${physicalNameFor('column', `${relation(`${MACHINE}_customer`)}/target-record-id`)} = $1
              WHERE record_id = $2`,
            [oak, mower],
          );
          // It differs already, and no save brought that: it can be corrected.
          await w.edit(JOB, id, { notes: 'Ask who pays' });
          assert.equal(await w.value(JOB, id, 'notes'), 'Ask who pays');
          assert.match(
            await agree(JOB, id),
            /Machine Mower names Oak as Customer, and this record names Birch as Customer/u,
          );
          assert.equal(await w.state(JOB, id), 'draft');
        });
      },
    ),
);
