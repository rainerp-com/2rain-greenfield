/**
 * BATCH-263: STEPS-2 beside what joined with it. Taking off a step that posts
 * or sets a field is never read as taking off an opened record; no field that
 * says what a quantity or an amount means is offered to a step; and what a
 * list issues is refused in words of its own for the newer reasons.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { stepActionRefusal } from '../../apps/web/src/step-actions.js';
import { settableFields } from '../../packages/canonical-model/src/linked-step.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import { draftStepOff } from '../../packages/customization/src/ai-draft.js';
import { linkedStepRemovals } from '../../packages/customization/src/linked-step.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { boundSteps } from '../../packages/postgres-provider/src/approval-linked-step.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { projectionPayload } from '../compiler/helpers.js';
import { creditLineRefusal } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import {
  dateInvoice,
  ORDER,
  postingBefore,
  postingRelease,
  postingSteps,
} from '../helpers/step-posting-fixture.js';
import { tryStepsOn } from '../helpers/three-in-one-setup.js';
import { lineHostAuthored } from '../helpers/line-host-fixture.js';

type Row = Record<string, unknown>;

test('every step of a list that posts can be taken off as the assistant names it', () => {
  const before = postingBefore();
  const chain = [...postingSteps(before), dateInvoice(before)].filter(
    (patch) => (patch as unknown as Row).action === 'Finish',
  );
  const applied = (patches: readonly unknown[]) => {
    const result = applyCustomizationPatches(before, patches as never);
    assert.equal(result.status, 'applied', JSON.stringify(result));
    return (result as { authored: Row }).authored;
  };
  const stepsOf = (design: Row) =>
    linkedStepRemovals(design).filter(
      ({ entityId, action }) => entityId === ORDER && action === 'Finish',
    );
  const all = stepsOf(applied(chain));
  assert.equal(all.length, chain.length);
  for (const step of all) {
    const { operation, link, madeBy, fieldId } = step;
    const patch = draftStepOff(
      { linkedStepRemovals: all },
      {
        kind: 'addLinkedStep',
        entity: ORDER,
        action: 'Finish',
        remove: true,
        operation,
        ...(link && { link }),
        ...(madeBy && { madeBy }),
        ...(fieldId && { fieldId }),
      },
    );
    // What another step still posts stays until that step is off.
    const makes = all.some((one) => one.madeBy === operation && !madeBy);
    const result = applyCustomizationPatches(before, [
      ...chain,
      patch,
    ] as never);
    assert.equal(
      result.status === 'applied',
      !makes,
      `${step.operationLabel}: ${JSON.stringify(result).slice(0, 300)}`,
    );
    if (!makes)
      assert.equal(
        stepsOf((result as { authored: Row }).authored).length,
        all.length - 1,
        `${step.operationLabel} was not taken off`,
      );
  }
});

test('a step is offered no unit, lot, currency, tax code or price terms of any line', () => {
  const { authored, failed } = tryStepsOn(
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Row,
  );
  assert.deepEqual(failed, []);
  for (const design of [authored, lineHostAuthored()]) {
    const offered = (design.entities as Row[]).flatMap(({ entityId }) =>
      settableFields(design, String(entityId)),
    );
    assert.ok(offered.length > 3);
    assert.deepEqual(
      offered.flatMap(({ fieldId, kind }) =>
        ['date', 'yesNo', 'choice', 'text'].includes(kind) &&
        // Customize offers a step the fields of its own types only (below);
        // of a supplier's bill the unit is a word beside an amount.
        (!fieldId.includes(':field.custom_') ||
          fieldId.endsWith('supplier_bills_lines_unit') ||
          !/unit$|lot_or_serial$|currency$|tax_code$|billing_proposal$|quantity$/u.test(
            fieldId,
          ))
          ? []
          : [fieldId],
      ),
      [],
      'a step may write what a quantity or an amount means',
    );
  }
});

test('inside a list Issue is refused in its own words also for goods that came back and lines credited', () => {
  const said = (message: string) =>
    stepActionRefusal(
      Object.assign(new Error(message), {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
      }),
      {
        kind: 'issueBill',
        step: 'Issue',
        typeLabel: 'Invoice',
        inList: { maker: 'Bill work order', dated: true },
        press: { action: 'Finish', record: 'work order', instead: [] },
      },
    );
  const general = said('openItem.neverHeardOf');
  assert.match(general, /do the steps one by one/u);
  const credit = [
    'openItemPost.creditOverLine: CAD 5.00 6.00',
    'openItemPost.creditOverInvoice: CAD 5.00 6.00',
    'openItemPost.creditOverQuantity: 1 2',
    'openItemPost.creditInvoiceUnavailable',
  ].map((key) => creditLineRefusal(new Error(key)) ?? key);
  const keys = ['openItem.supplyOverTaken', ...credit];
  assert.equal(
    said('openItem.supplyOverTaken'),
    'Nothing was done. Some of what the draft invoice charges for has come back to stock. Press “Bill work order” on this work order, which brings the draft up to date, then press “Finish” again.',
  );
  for (const key of keys) {
    assert.match(said(key), /^Nothing was done\. \S/u, key);
    assert.notEqual(said(key), general, `${key} has no words of its own`);
    assert.doesNotMatch(said(key), /openItem(?:Post)?\./u, key);
  }
});

test('an approval binds a step on what the list has yet to make as it is designed, and looks for no record of it', async () => {
  const { application } = parseCompiledApplication(postingRelease());
  const payload = projectionPayload<never>(
    application.compiled,
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  const definition = parsePinnedOperationCatalog(payload).find(
    ({ operationId }) =>
      operationId === 'northstar.app:operation.custom_work_order_action_take',
  );
  assert.ok(definition?.effect.kind === 'transitionStateEffect');
  const posting = definition.effect.linkedSteps?.filter((one) => one.madeBy);
  assert.equal(posting?.length, 1);
  assert.deepEqual(
    await boundSteps(
      {
        query: () => assert.fail('a record that is not made yet was asked for'),
      } as never,
      { entities: [], relations: [] } as never,
      { projections: { operation: { payload } } } as never,
      {
        ...definition,
        effect: { ...definition.effect, linkedSteps: posting },
      } as never,
      '00000000-0000-4000-8000-000000000001',
    ).catch(({ message }: Error) => message),
    posting,
    'the step on what is not made yet stops the approval',
  );
});
