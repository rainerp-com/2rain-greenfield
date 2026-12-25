// postgres-suite: postgres-543 (estimate 150 s)
/**
 * CUSTOMER-TERMS-1 on PostgreSQL: a job in sections. The days agreed on the
 * job reach the bill that stands for its sections, and a section with days of
 * its own is billed on a draft of its own.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILL,
  CONTRACT_STEPS,
  DEAL,
  SECTION,
} from '../helpers/proof2-make-contract.js';
import { office } from '../helpers/proof2-make-deal.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { entity, relation } from '../helpers/proof-names.js';
import type { Step } from '../helpers/three-in-one-setup.js';

const TERMS: Step = {
  name: 'When a bill is due',
  draft: () => ({
    kind: 'declareDueTerms',
    entity: entity(BILL),
    companyDays: '30',
    orders: [`${entity(SECTION)} new`, `${relation(`${SECTION}_project`)} new`],
  }),
};

test('the days of a job reach its sections', { timeout: 1_200_000 }, () =>
  withMakeWorld(
    'customer-terms-sections',
    [...CONTRACT_STEPS, TERMS],
    async (w) => {
      await w.books();
      const o = office(w, await w.party('Customer A'));
      const due = async (bill: string) => {
        // What is billed up to a percent is earned the day it is pressed.
        await o.issue(bill);
        const [from, to] = [
          await o.shown(BILL, bill, 'document_date'),
          await o.shown(BILL, bill, 'due_date'),
        ];
        return (Date.parse(to!) - Date.parse(from!)) / 86_400_000;
      };
      const working = async (name: string, own?: string) => {
        const deal = await o.deal(name, [
          { name: 'A', agreed: '2400' },
          { name: 'B', agreed: '1500' },
          { name: 'C', agreed: '700' },
        ]);
        await w.edit(DEAL, deal.id, { days_to_pay: '45' });
        if (own)
          await w.edit(SECTION, deal.sections[1]!.id, { days_to_pay: own });
        await w.move(DEAL, deal.id, 'agree');
        for (const { id } of deal.sections) await o.startByHand(deal.id, id);
        const bills = [];
        for (const section of deal.sections)
          bills.push(await o.billUpTo(section, '100'));
        return bills;
      };
      const one = await working('One');
      assert.equal(new Set(one.map(({ documentId }) => documentId)).size, 1);
      assert.equal(await due(one[0]!.documentId), 45);

      const [a, b, c] = await working('Two', '14');
      assert.equal(c!.documentId, a!.documentId);
      assert.notEqual(b!.documentId, a!.documentId);
      assert.match(
        String(b!.notes),
        /has a draft of its own: what belongs together with it is due on another day/u,
      );
      assert.equal(await due(a!.documentId), 45);
      assert.equal(await due(b!.documentId), 14);
    },
  ),
);
