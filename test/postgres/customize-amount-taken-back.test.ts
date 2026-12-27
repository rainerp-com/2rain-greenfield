// postgres-suite: postgres-632 (estimate 330 s)
/**
 * ROLLBACK-DRIFT-2 slice 4 on PostgreSQL, through the Customize service: an
 * amount typed in CAD never comes back in USD after OTHER changes went live in
 * between (a rolled back change used to refuse those, so nobody could get
 * there): a field, a field of a line table and a whole record type. In CAD
 * the field comes back as it was typed. Nor does a choice come back under
 * another name.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { id, type Json } from '../helpers/record-follows-fixture.js';
import { field, twoCompanies, ZORBLE } from '../helpers/taken-back-world.js';

const money = (label: string, code: string): Json => ({
  label,
  type: 'money',
  scale: 2,
  currency: { kind: 'fixed', code },
});
const deposit = (code: string): Json => ({
  kind: 'addField',
  entity: ZORBLE,
  field: money('Deposit', code),
});
const parts = (code: string): Json => ({
  kind: 'addLineTable',
  entity: ZORBLE,
  label: 'Piece',
  fields: [{ label: 'Piece', type: 'text' }, money('Price', code)],
});
const bond = (code: string): Json => ({
  kind: 'addRecordType',
  label: 'Quandle',
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, money('Fee', code)],
});
const refused = (label: string) =>
  `"${label}" held amounts in CAD before it was taken away, and they would come back as amounts in USD. Choose another name.`;

test(
  'an amount never comes back in another currency, whatever went live since',
  { timeout: 1_200_000 },
  () =>
    twoCompanies('amount-taken-back', async (a, b) => {
      await a.makeZorbles();
      const kept = await (async () => {
        await a.ship(deposit('CAD'), 'the amount');
        const record = await a.add({ name: 'One', deposit: '500' });
        await a.takeBack();
        return record;
      })();
      await a.ship(
        parts('CAD'),
        'an amount taken back refused the next change',
      );
      await a.takeBack();
      await a.ship(bond('CAD'), 'lines taken back refused the next change');
      await a.add({ name: 'Q', fee: '70' }, 'quandle');
      await a.takeBack();
      await b.makeZorbles();
      await a.ship(field('Memo'), 'a record type taken back refused the next');

      for (const [change, label] of [
        [deposit('USD'), 'Deposit'],
        [parts('USD'), 'Price'],
        [bond('USD'), 'Fee'],
      ] as const)
        assert.equal(
          await a.draft(change),
          refused(label),
          'an old amount returns in another currency',
        );
      // The same currency is the same field: the amount is there again.
      await a.ship(deposit('CAD'), 'the same amount does not come back');
      assert.equal(
        Number((await a.read(kept)).values[id('field', 'zorble_deposit')]),
        500,
      );
    }),
);
