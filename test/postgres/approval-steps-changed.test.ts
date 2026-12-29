// postgres-suite: postgres-764 (estimate 200 s)
/**
 * APPROVAL-STEPS-1: a company goes from one form of an approval to the other
 * while records stand on it. What was approved by amount is still billed after
 * the approval goes by steps, and the other way round; and a request asked in
 * one form tells its figure and its values to nobody once the other form is
 * live. With somebody who may approve and may not read the value: they are told
 * neither it nor what follows from it. On record types a company made.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  above,
  abroadOf,
  field,
  inOrder,
  KILN,
  NS,
  OWNER,
  relation,
  role,
  TRIAL,
} from '../helpers/approval-steps-design.js';
import { withKilns, type Run } from '../helpers/approval-steps-world.js';

const TRIAL_FEE = field('custom_glaze_trial_fee');
const TOTAL = field('custom_kiln_order_total');
const PASS = `${NS}:operation.custom_glaze_trial_action_pass`;
const FIRING = 'custom_firing';
const FAR = abroadOf('custom_glaze_trial');
/** The books may approve both, and at first read neither a grower nor a line.
 * Who has the role keeps those rights until it is given again. */
const books = (...more: readonly string[]) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey: 'books',
    label: 'Books',
    applicationPermissions: [
      'custom_kiln_order_approve_agree',
      'custom_kiln_order_action_agree',
      'custom_kiln_order_read',
      'custom_glaze_trial_approve_pass',
      'custom_glaze_trial_action_pass',
      'custom_glaze_trial_read',
      'legal_entity_read',
      ...more,
    ].map((local) => `${NS}:permission.${local}`),
  },
});
const passing = (...steps: readonly object[]) => ({
  kind: 'requireApproval',
  entity: TRIAL,
  action: 'Pass',
  inOrder: { steps },
});
/** What is made from an order that was agreed, and from a trial that passed. */
const makeFiring = (source: string, local: string) => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Make firing',
  source,
  target: {
    kind: 'create',
    entity: `${NS}:entity.${FIRING}`,
    backLink: relation(`${FIRING}_${local.replace('custom_', '')}`),
    header: [
      { from: field(`${local}_name`), to: field(`${FIRING}_name`) },
      { from: field(`${local}_fee`), to: field(`${FIRING}_price`) },
    ],
    repeat: 'once',
  },
});
const NEXT = [
  {
    kind: 'addRecordType',
    label: 'Firing',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      {
        label: 'Price',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
      },
    ],
  },
  {
    kind: 'addLink',
    entity: `${NS}:entity.${FIRING}`,
    label: 'Kiln order',
    target: KILN,
  },
  {
    kind: 'addLink',
    entity: `${NS}:entity.${FIRING}`,
    label: 'Glaze trial',
    target: TRIAL,
  },
  makeFiring(KILN, 'custom_kiln_order'),
  makeFiring(TRIAL, 'custom_glaze_trial'),
];
const byAmount = (
  entity: string,
  action: string,
  fieldId: string,
  ...approvers: readonly string[]
) => ({
  kind: 'requireApproval',
  entity,
  action,
  amount: { fieldId },
  steps: approvers.map((roleKey, at) => ({
    above: `${String(at + 5)}00.00`,
    approver: role(roleKey),
  })),
});

test(
  'an approval goes from one form to the other while records stand on it',
  { timeout: 900_000 },
  async (t) => {
    await withKilns(
      'approval-steps-changed',
      async (w) => {
        const { buyer, sam, ben, owner } = w.people;
        const world = worldOver(w.app.runtime, String(w.connection.database));
        const abroad = await w.grower('abroad');
        const here = await w.grower('here');
        const at = async (order: string, step: number) =>
          (await w.waiting(order)).find((one) => one.step === step)!.id;
        const table = (who: Run, order: string) =>
          who((view) =>
            w.app.runtime.recordApprovals.stepsOf!(view, PASS, order, COMPANY),
          );
        const listed = (who: Run) =>
          who((view) => w.app.runtime.recordApprovals.worklist(view));

        // Asked and approved by amount.
        const passed = await w.order(abroad, ['8123']);
        await w.decide(sam, await w.ask(passed));
        assert.equal(await w.press(passed), 'succeeded');
        const waits = await w.order(abroad, ['8124']);
        const waiting = await w.ask(waits);

        // The role reads growers now; Ben was not given it again.
        await w.publish([books('custom_grower_read')]);
        await w.publish([
          passing(
            { approver: role('shop'), when: FAR },
            { approver: role('books'), when: FAR },
            { approver: OWNER },
          ),
        ]);
        await t.test(
          'a real approver who may not read the linked value is told neither it nor what follows from it',
          async () => {
            const far = await w.trial(abroad, { [TRIAL_FEE]: '7' });
            const near = await w.trial(here, { [TRIAL_FEE]: '7' });
            const [one, two] = [await table(ben, far), await table(ben, near)];
            assert.equal(one?.[0]?.hidden, true);
            assert.deepEqual(
              one,
              two,
              'the step after a hidden one tells whether that one is needed',
            );
            assert.equal(one?.[2]?.state, 'next');
            // Whoever may see it reads where it stands.
            assert.equal((await table(sam, near))?.[2]?.state, 'toAsk');

            await w.ask(far);
            assert.equal(await w.decide(sam, await at(far, 1)), 'nextStep');
            const id = await at(far, 2);
            const told = [
              ...(await listed(ben)),
              ...(await w.history(far, ben)),
            ].filter(({ approvalId }) => approvalId === id);
            assert.equal(told.length, 2);
            for (const { amountHidden, amountStep } of told) {
              assert.equal(amountHidden, true);
              assert.deepEqual(amountStep, { step: 2, of: 3, inOrder: true });
            }
            assert.doesNotMatch(
              JSON.stringify([await table(ben, far), told]),
              /Abroad/u,
            );
            assert.equal(await w.decide(ben, id), 'amountReadRequired');
            assert.equal(
              await w.decide(ben, id, 'DECLINED', 'not mine to see'),
              'decided',
            );
          },
        );

        // Approved in steps, with what each condition read.
        await w.publish([passing({ approver: role('shop'), when: FAR })]);
        const agreed = await w.trial(abroad, { [TRIAL_FEE]: '900' });
        await w.decide(sam, await w.ask(agreed));
        assert.equal(await w.press(agreed, 'pass'), 'succeeded');
        const open = await w.trial(abroad, { [TRIAL_FEE]: '901' });
        const asked = await w.ask(open);

        // Each approval takes the other form.
        await w.publish([
          byAmount(TRIAL, 'Pass', TRIAL_FEE, 'shop', 'books'),
          inOrder([
            { approver: role('books') },
            { approver: OWNER, when: above('10000') },
          ]),
        ]);

        await t.test(
          'what was approved by amount is still billed after the approval goes by steps, and its history opens',
          async () => {
            const history = await w.history(passed, sam);
            assert.deepEqual(
              history.map(({ status }) => status),
              ['CONSUMED'],
            );
            const made = await world.invoke(
              'custom_kiln_order_firing_generate',
              {
                recordId: passed,
                expectedRevision: (
                  await world.read('custom_kiln_order', passed)
                ).revision,
              },
            );
            assert.equal(made.outcome, 'succeeded');
          },
        );

        await t.test(
          'what was approved in steps is still billed after the approval goes by amount, and its history opens',
          async () => {
            const history = await w.history(agreed, sam);
            assert.deepEqual(
              history.map(({ status }) => status),
              ['CONSUMED'],
            );
            const made = await world.invoke(
              'custom_glaze_trial_firing_generate',
              {
                recordId: agreed,
                expectedRevision: (
                  await world.read('custom_glaze_trial', agreed)
                ).revision,
              },
            );
            assert.equal(made.outcome, 'succeeded');
          },
        );

        await t.test(
          'an amount asked before is told to nobody once steps are live',
          async () => {
            for (const [who, record] of [
              [ben, passed],
              [sam, passed],
              [owner, passed],
              [buyer, waits],
            ] as const) {
              const [request] = await w.history(record, who);
              assert.ok(request);
              assert.doesNotMatch(
                JSON.stringify(request),
                /8,?12[34]/u,
                'APPROVAL-STEPS-1 form: a stored amount was told by the design of today',
              );
              assert.equal(request.amountUnread, 'otherForm');
            }
            assert.equal(await w.decide(sam, waiting), 'notDecidable');
          },
        );

        await t.test(
          'what a step read is told to nobody once an amount is live',
          async () => {
            for (const [who, record] of [
              [ben, agreed],
              [sam, agreed],
              [owner, agreed],
              [sam, open],
              [buyer, open],
            ] as const) {
              const [request] = await w.history(record, who);
              assert.ok(request);
              assert.doesNotMatch(
                JSON.stringify(request),
                /Abroad|Country/u,
                'APPROVAL-STEPS-1 form: what a step read was told by the design of today',
              );
              assert.equal(request.amountUnread, 'otherForm');
            }
            assert.equal(await w.decide(sam, asked), 'stale');
          },
        );
      },
      [
        ...NEXT,
        books(),
        byAmount(KILN, 'Agree', TOTAL, 'shop'),
        passing({ approver: OWNER }),
      ],
    );
  },
);
