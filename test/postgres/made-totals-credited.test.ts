// postgres-suite: postgres-489 (estimate 170 s)
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  draftMadeTotal,
  madeTotalOffers,
} from '../../packages/customization/src/index.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { creditBench } from '../helpers/staff-credit-lines.js';
import { BILL, CREDIT } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';
import { PHASE, PROJECT, sharesInitial } from '../helpers/shares-setup.js';
import {
  entity,
  field,
  set,
  type Step,
} from '../helpers/three-in-one-setup.js';
import { visibleText } from '../helpers/visible-text.js';

/** The amount agreed, what was billed of it so far, and what is left. */
const agreed: Step = {
  name: 'Projects say what was agreed',
  draft: () =>
    set([
      {
        kind: 'addField',
        entity: entity(PROJECT),
        field: {
          label: 'Agreed in all',
          type: 'money',
          currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(PROJECT),
        value: { kind: 'createOnly', fieldId: field(`${PROJECT}_currency`) },
      },
    ]),
};
const totals: Step = {
  name: 'Projects show what was billed so far',
  draft: (authored) => {
    const change = draftMadeTotal(
      madeTotalOffers(normalizeApplicationPackage(authored as never)),
      {
        entityId: entity(PROJECT),
        madeEntityId: entity(BILL),
        measure: 'amount',
        label: 'Invoiced up to now',
        leftOf: 'Agreed in all',
        leftLabel: 'Open of it',
      },
    );
    assert.ok(change, 'the total of what its button billed is not offered');
    return change as ReturnType<Step['draft']>;
  },
};

// MADE-PLAN-1, part 3: 1,000.00 agreed, 60 % of it billed and issued. A credit
// note of 100.00 takes its part off once it is issued, and gives it back when
// it is voided; what is left follows each time.
test('what was billed so far less what issued credit notes took back', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const model = await session.active();
      const c = await creditBench(f, session, model.permissions);
      const { b, customer } = c;
      const project = await b.create(
        PROJECT,
        { name: 'Hall', currency: 'CAD', agreed_in_all: '1000' },
        { customer },
      );
      const phase = await b.create(
        PHASE,
        { line_number: '1', phase: 'Frame', agreed: '1000', deposit: '0' },
        { parent: project },
      );
      const said = async () => {
        const text = visibleText(await b.page(PROJECT, project));
        return ['Invoiced up to now', 'Open of it'].map((label) => {
          const at = text.indexOf(label);
          const near = at < 0 ? text.slice(-1500) : text.slice(at, at + 200);
          const amount =
            /^\s*(?:CAD\s*(-?[\d,]+\.\d\d)|(-?[\d,]+\.\d\d)\s*CAD)/u.exec(
              at < 0 ? '' : near.slice(label.length),
            );
          return amount === null
            ? `no ${label} in: ${near}`
            : `${amount[1] ?? amount[2]!} CAD`;
        });
      };
      assert.deepEqual(await said(), ['0.00 CAD', '1,000.00 CAD']);
      const { capabilityResult } = await b.invoke(
        await b.request(`${PROJECT}_customer_bill_generate`, {
          recordId: project,
          expectedRevision: 1,
          shares: [{ lineId: phase, upTo: '60' }],
        }),
      );
      const { documentId: bill } = capabilityResult as { documentId: string };
      await b.invoke(
        await b.request(`${BILL}_update`, {
          recordId: bill,
          expectedRevision: (await b.header(BILL, bill)).revision,
          patch: {
            [`northstar.app:field.${BILL}_document_date`]:
              b.terms.document_date,
          },
        }),
      );
      assert.deepEqual(
        await said(),
        ['0.00 CAD', '1,000.00 CAD'],
        'a draft bill counts as billed',
      );
      await b.issue(BILL, bill);
      assert.deepEqual(await said(), ['600.00 CAD', '400.00 CAD']);

      const { rows } = await f.pool.query<{ id: string }>(
        'SELECT line_id::text AS id FROM platform.open_item_supplied_lines WHERE item_id = $1 AND released_at IS NULL',
        [bill],
      );
      const note = await c.credit({ id: bill }, [[rows[0]!.id, '100']]);
      assert.deepEqual(
        await said(),
        ['600.00 CAD', '400.00 CAD'],
        'a draft credit note takes something off',
      );
      await b.issue(CREDIT, note);
      assert.deepEqual(
        await said(),
        ['500.00 CAD', '500.00 CAD'],
        'an issued credit note takes nothing off',
      );
      // It is used on its bill by itself; what is used cannot be voided.
      await c.release(note);
      assert.deepEqual(await said(), ['500.00 CAD', '500.00 CAD']);
      await c.voided(CREDIT, note);
      assert.deepEqual(
        await said(),
        ['600.00 CAD', '400.00 CAD'],
        'a voided credit note still takes something off',
      );
      await c.voided(BILL, bill);
      assert.deepEqual(
        await said(),
        ['0.00 CAD', '1,000.00 CAD'],
        'a voided bill still counts as billed',
      );
    },
    { drafts: true, initial: sharesInitial([agreed, totals]) },
  );
});
