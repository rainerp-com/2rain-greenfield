// postgres-suite: postgres-544 (estimate 170 s)
/**
 * RECORD-FOLLOWS-1 with money: a follower that is billed is left alone, and
 * named, while its bill stands; once the bill is void it follows again. The
 * bill is a real one, issued by its own button.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { REPAIR, STANDS_STEPS } from '../helpers/billed-stands-fixture.js';
import { REMINDERS } from '../helpers/record-follows-invoice.js';
import { standsWorld } from '../helpers/billed-stands-world.js';
import { entity, field, N, relation } from '../helpers/proof-names.js';
import { day } from '../helpers/proof2-make-deal.js';
import { BILL } from '../helpers/proof2-make-contract.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import {
  link,
  recordType,
  set,
  type Step,
} from '../helpers/three-in-one-setup.js';

const VISIT = 'custom_visits';
const step = (name: string, patch: object): Step => ({
  name,
  draft: () => patch,
});
const STEPS: readonly Step[] = [
  ...STANDS_STEPS,
  step(
    'Visits',
    set([
      recordType('Visits', [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Wanted on', type: 'date' },
      ]),
      link(entity(VISIT), 'Customer', entity('party')),
    ]),
  ),
  step('The day of a repair', {
    kind: 'addField',
    entity: entity(REPAIR),
    field: { label: 'Day', type: 'date' },
  }),
  step('Its visit', link(entity(REPAIR), 'Visit', entity(VISIT), false)),
  step('The button', {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Plan repair',
    source: entity(VISIT),
    target: {
      kind: 'create',
      entity: entity(REPAIR),
      backLink: relation(`${REPAIR}_visit`),
      header: [
        ...['name', 'currency'].map((one) => ({
          from: field(`${VISIT}_${one}`),
          to: field(`${REPAIR}_${one}`),
        })),
        { from: field(`${VISIT}_wanted_on`), to: field(`${REPAIR}_day`) },
        {
          from: relation(`${VISIT}_customer`),
          to: relation(`${REPAIR}_customer`),
        },
      ],
      repeat: 'once',
    },
  }),
  // It still follows while it is open, unless it is billed.
  step('It follows', {
    kind: 'declareFollower',
    entity: entity(VISIT),
    button: `${N}operation.custom_visits_repairs_generate`,
    dateFrom: field(`${VISIT}_wanted_on`),
    dateTo: field(`${REPAIR}_day`),
    follows: ['draft', 'open'].map((one) => `${N}state.${REPAIR}_${one}`),
    callOff: [`${N}operation.${REPAIR}_action_cancel`],
  }),
  ...REMINDERS,
];

test('a billed record no longer follows, until its bill is void', () =>
  withMakeWorld('record-follows-billed', STEPS, async (w) => {
    const o = await standsWorld(w);
    const customer = await w.party('Customer F');
    /** Reviewed and confirmed as the page does; what it then says. */
    const notesOf = (operation: string, record: string) =>
      w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        async (view) => {
          const { operationGateway, operationMediation } = w.app.runtime;
          const operationId = `${N}operation.${operation}`;
          const { review, grant } =
            await operationGateway.prepareIssueConfirmation(
              view,
              operationId,
              record,
              COMPANY,
            );
          const done = await operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input: review.input,
              confirmationGrant: grant,
              idempotencyKey: randomUUID(),
            },
            operationMediation.issueInvocation(view, 'UI'),
          );
          return (done.capabilityResult as { notes?: string[] }).notes ?? [];
        },
      );
    /** Read what follows, then say yes to it. */
    const save = async (visit: string, day: string | null) =>
      w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        async (view) => {
          const { operationGateway, operationMediation } = w.app.runtime;
          const request = {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: `${N}operation.${VISIT}_update`,
            input: {
              ...(await w.onRecord(VISIT, visit)),
              patch: { [field(`${VISIT}_wanted_on`)]: day },
            } as never,
            confirmationGrant: null,
          };
          const ui = (read?: string) =>
            operationMediation.issueInvocation(
              view,
              'UI',
              COMPANY,
              undefined,
              read,
            );
          const asked = await operationGateway.previewFollows(
            view,
            { ...request, idempotencyKey: randomUUID() },
            ui(),
          );
          await operationGateway.invoke(
            view,
            { ...request, idempotencyKey: randomUUID() },
            ui(asked?.digest),
          );
          return asked?.sentences ?? [];
        },
      );
    const visit = await w.create(
      VISIT,
      { name: 'V1', currency: 'CAD' },
      { customer },
    );
    assert.deepEqual(await save(visit, '2031-06-12'), [
      'Repairs for 12 June 2031 is planned (Visits “V1”).',
    ]);
    const { rows } = await w.pool.query<{ id: string }>(
      'SELECT target_record_id::text AS id FROM platform.docgen_raised_records WHERE source_record_id=$1',
      [visit],
    );
    const repair = rows[0]!.id;
    await w.create(
      `${REPAIR}_lines`,
      { line_number: '1', work: 'Pump', sold_at: '120' },
      { parent: repair },
    );
    await w.move(REPAIR, repair, 'open');
    assert.deepEqual(await save(visit, '2031-06-13'), [
      'Repairs “V1” moves from 12 June 2031 to 13 June 2031 (Visits “V1”).',
    ]);
    const bill = (await o.billCosts(repair)).documentId;
    await w.edit(BILL, bill, { document_date: day() });
    // Issuing posts: what follows the invoice is told, not done with it.
    assert.match(
      (await notesOf(`${BILL}_action_issue`, bill)).join(' '),
      /^A Reminder is needed now \(.+\), and is not made by this\. Press “Plan reminder” on the page of the .+\.$/u,
    );
    const { capabilityResult } = await w.press(
      `${BILL}_reminder_generate`,
      await w.onRecord(BILL, bill),
    );
    assert.ok(capabilityResult);
    assert.deepEqual(await save(visit, '2031-06-15'), [
      'Repairs “V1” is billed already, so it stays as it is, on 13 June 2031 (Visits “V1”).',
    ]);
    assert.equal(
      String(await w.value(REPAIR, repair, 'day')),
      '2031-06-13',
      'a billed repair kept its day',
    );
    await save(visit, null);
    assert.equal(await o.state(REPAIR, repair), 'open', 'it was not cancelled');
    const voided = await w.press(
      `${BILL}_action_void`,
      await w.onRecord(BILL, bill, {}),
    );
    assert.match(
      ((voided.capabilityResult as { notes?: string[] }).notes ?? []).join(' '),
      /^Reminder “.+” has no action that calls it off, so it stays as it is \(.+\)\.$/u,
    );
    assert.equal(await o.state(BILL, bill), 'void');
    assert.deepEqual(await save(visit, '2031-06-20'), [
      'Repairs “V1” moves from 13 June 2031 to 20 June 2031 (Visits “V1”).',
    ]);
    await save(visit, null);
    assert.equal(await o.state(REPAIR, repair), 'cancelled');
  }));
