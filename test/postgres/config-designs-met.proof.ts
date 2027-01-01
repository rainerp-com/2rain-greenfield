/**
 * SETUP-CHECK-1: the reader's wrong designs in the application itself. Each was
 * called good by the first check and is refused here; now the check tells it.
 * Run by hand: `node --import tsx --test` this file.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import {
  entity,
  field,
  id,
  operation,
  relation,
} from '../helpers/config-made-up.js';
import { presses } from '../helpers/config-press.js';
import { ConfigDriver, withConfigWorld } from '../helpers/config-world.js';
import { MET } from '../helpers/config-wrong.js';

test(
  'what the application refuses the check has told',
  { timeout: 400_000 },
  async (t) => {
    const design = MET();
    const report = checkConfig(design);
    const told = (does: string, question: string, answer = 'doesNotHold') => {
      const found = report.findings.filter(
        (one) => one.subject === operation(does) && one.answer === answer,
      );
      assert.ok(
        found.some((one) => one.question === question),
        `${does}: ${JSON.stringify(found.map((one) => one.question))}`,
      );
    };
    await withConfigWorld(
      'config-met',
      design,
      hireRelease(design),
      async (at) => {
        const driver = new ConfigDriver(at, design, report);
        const { make, press } = presses(at, driver);
        const refusedAt = async (
          name: string,
          work: () => Promise<string>,
          like: RegExp,
        ) =>
          t.test(name, async (inner) => {
            const said = await work();
            inner.diagnostic(said.slice(0, 300));
            assert.notEqual(said, 'succeeded');
            assert.match(said, like);
          });
        const revisionOf = async (local: string, recordId: string) =>
          (await at.world.read(`custom_${local}`, recordId)).revision;
        const edit = async (
          local: string,
          recordId: string,
          key: string,
          value: string,
        ) =>
          driver.invoke(
            driver.owner(),
            operation(`${local}_update`),
            {
              recordId,
              expectedRevision: await revisionOf(local, recordId),
              patch: { [field(`${local}_${key}`)]: value },
            },
            false,
          );
        /** Asked by the owner, answered by these people. */
        const yes = async (
          local: string,
          does: string,
          recordId: string,
          by: string,
        ) => {
          const expectedRevision = await revisionOf(local, recordId);
          const asked = await driver.owner()((view) =>
            at.runtime.recordApprovals.submit(
              view,
              operation(does),
              { recordId, expectedRevision },
              COMPANY,
            ),
          );
          return at.people.get(`somebody with the role “${by}”`)!((view) =>
            at.runtime.recordApprovals.decide(
              view,
              asked,
              'APPROVED',
              'I looked at it',
            ),
          ).then(String, (error: Error) => error.message);
        };

        await refusedAt(
          'M5 a button copies what the other type never takes',
          async () => {
            const { recordId } = await make('sighting', { count: '3' });
            told('sighting_report_generate', 'what');
            return press('sighting', 'sighting_report_generate', recordId);
          },
          /check large does not pass/u,
        );
        await refusedAt(
          'M3 the score sticks: File is refused, and so is the edit',
          async () => {
            const { recordId } = await make('trial', { score: '3' });
            assert.equal(
              await press('trial', 'trial_action_finish', recordId),
              'succeeded',
            );
            told('trial_action_file', 'when');
            assert.notEqual(
              await edit('trial', recordId, 'score', '20'),
              'succeeded',
            );
            return press('trial', 'trial_action_file', recordId);
          },
          /check high does not pass/u,
        );
        await t.test(
          'M6 a step needs the yes of the other record: refused, and after that yes it goes',
          async () => {
            const boat = await make('boat');
            const trip = await make('trip', {}, { boat: boat.recordId });
            told('trip_action_leave', 'marked');
            const leave = () =>
              press('trip', 'trip_action_leave', trip.recordId, {
                reviewed: true,
              });
            assert.match(await leave(), /needsApproval/u);
            assert.equal(
              await yes('boat', 'boat_action_cast_off', boat.recordId, 'Admin'),
              'decided',
            );
            assert.equal(await leave(), 'succeeded');
          },
        );
        await refusedAt(
          'M2 the credit of the buyer was never filled in',
          async () => {
            const buyer = await make('buyer');
            const order = await make(
              'order',
              { count: '3' },
              { buyer: buyer.recordId },
            );
            told('order_action_send', 'marked');
            return press('order', 'order_action_send', order.recordId);
          },
          /check credit does not pass/u,
        );
        await refusedAt(
          'M2 a buyer is needed when the quote is for a customer',
          async () => {
            const { recordId } = await make('quote', {
              for: id('option.custom_quote_for_customer'),
            });
            told('quote_action_send', 'marked');
            return press('quote', 'quote_action_send', recordId);
          },
          /Buyer/u,
        );
        await refusedAt(
          'M1 the photo: not known, and never good',
          async () => {
            const { recordId } = await make('job');
            assert.equal(report.types.get(entity('job')), 'notKnown');
            return press('job', 'job_action_close', recordId);
          },
          /Photos/u,
        );
        await refusedAt(
          'M4 a second parcel of the same name, and the name is locked',
          async () => {
            const first = await make('parcel');
            const second = await make('parcel');
            for (const { recordId } of [first, second])
              await press('parcel', 'parcel_action_hand_in', recordId);
            told('parcel_action_give', 'when');
            assert.notEqual(
              await edit('parcel', second.recordId, 'name', 'Other'),
              'succeeded',
            );
            return press('parcel', 'parcel_action_give', second.recordId);
          },
          /./u,
        );
        await refusedAt(
          'M4 two links that never agree again',
          async () => {
            const [a, b] = [await make('ship'), await make('ship')];
            const sailing = await make('sailing', {}, { ship: a.recordId });
            const load = await make(
              'load',
              {},
              { sailing: sailing.recordId, ship: b.recordId },
            );
            // Only Archive leads on from there, and that is a hint.
            assert.ok(
              report.hints.some(
                ({ subject, story }) =>
                  subject === operation('load_action_send') &&
                  /only Archive is left/u.test(story),
              ),
            );
            const changed = await driver
              .setLink(
                driver.owner(),
                entity('load'),
                relation('load_ship'),
                load.recordId,
                a.recordId,
              )
              .catch((error: Error) => error.message);
            assert.notEqual(changed, 'succeeded');
            return press('load', 'load_action_send', load.recordId);
          },
          /./u,
        );
        await t.test(
          'M8 who may press and not read is refused; who may read it goes',
          async () => {
            const { recordId } = await make('permit');
            const give = async (who: string) =>
              driver.invoke(
                at.people.get(`somebody with the role “${who}”`)!,
                operation('permit_action_give'),
                {
                  recordId,
                  expectedRevision: await revisionOf('permit', recordId),
                },
                false,
              );
            const by = report.can.find(
              ({ act }) => act.actId === operation('permit_action_give'),
            )!.by;
            assert.ok(!by.some((one) => one.includes('Clerk')));
            assert.ok(by.some((one) => one.includes('Porter')));
            assert.notEqual(await give('Clerk'), 'succeeded');
            assert.equal(await give('Porter'), 'succeeded');
          },
        );
        await t.test(
          'M7 what every company shares, a role may not approve',
          async () => {
            const recordId = randomUUID();
            assert.equal(
              await driver.invoke(
                driver.owner(),
                operation('buoy_create'),
                {
                  recordId,
                  values: { [field('buoy_name')]: 'A name' },
                  relations: {},
                },
                false,
              ),
              'succeeded',
            );
            told('buoy_action_take', 'who');
            assert.equal(
              await yes('buoy', 'buoy_action_take', recordId, 'Keeper'),
              'notDecidable',
            );
            const order = await make('oil_order');
            assert.equal(
              await yes(
                'oil_order',
                'oil_order_action_send',
                order.recordId,
                'Keeper',
              ),
              'decided',
              'the same person, on a record of the own company',
            );
          },
        );
      },
    );
  },
);
